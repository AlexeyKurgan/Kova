"""Local headless-browser research for user URLs and search queries.

Kova uses a locally installed Chromium/Edge. It does not download or embed a
browser and does not upload the project. One Chrome process is used for a
research pass so pages can be searched, opened, scrolled and expanded.
"""
from __future__ import annotations

import base64
import ipaddress
import json
import os
import re
import shutil
import socket
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, quote_plus, unquote, urljoin, urlparse

import requests
import websocket
from bs4 import BeautifulSoup

MAX_TEXT = 24_000
MAX_LINKS = 60
MAX_PAGES = 4
MAX_SEARCH_RESULTS = 6
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


class BrowserError(RuntimeError):
    pass


def _candidates() -> list[Path]:
    values: list[Path] = []
    env = os.environ.get("KOVA_BROWSER", "").strip()
    if env:
        values.append(Path(env))
    local = Path(os.environ.get("LOCALAPPDATA", ""))
    values.extend(
        [
            local / "ms-playwright" / "chromium-1248" / "chrome-win64" / "chrome.exe",
            Path("C:/Program Files/Google/Chrome/Application/chrome.exe"),
            Path("C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"),
            Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"),
            Path("C:/Program Files/Microsoft/Edge/Application/msedge.exe"),
        ]
    )
    return [path for path in values if path.is_file()]


def browser_path() -> Path | None:
    found = _candidates()
    if found:
        return found[0]
    for name in ("chrome", "msedge"):
        which = shutil.which(name)
        if which:
            return Path(which)
    return None


def _env_allow_hosts() -> set[str]:
    raw = os.environ.get("KOVA_BROWSER_ALLOW_HOSTS", "")
    return {item.strip().lower() for item in raw.split(",") if item.strip()}


MULTI_LABEL_SUFFIXES = {
    "co.uk", "com.ua", "co.za", "com.au", "co.jp", "com.br", "com.mx",
    "co.in", "com.tr", "com.cn", "co.kr", "co.nz", "com.sg", "com.hk",
    "com.tw", "co.il", "com.pl", "com.ar", "com.co", "com.pe", "com.ec",
    "com.uy", "com.py", "com.bo", "com.do", "com.gt", "com.sv", "com.hn",
    "com.ni", "com.pa", "com.cr",
}


def _base_host(host: str) -> str:
    parts = (host or "").lower().rstrip(".").split(".")
    if len(parts) >= 3 and ".".join(parts[-2:]) in MULTI_LABEL_SUFFIXES:
        return ".".join(parts[-3:])
    return ".".join(parts[-2:]) if len(parts) >= 2 else (parts[0] if parts else "")


def host_allowed(host: str, allowed: set[str] | None = None) -> bool:
    value = (host or "").strip().lower().rstrip(".")
    if not value:
        return False
    strict = _env_allow_hosts()
    if strict:
        return any(value == item or value.endswith("." + item) for item in strict)
    dynamic = {item.lower().rstrip(".") for item in (allowed or set())}
    if not dynamic:
        return True
    return any(
        value == item
        or value.endswith("." + item)
        or item.endswith("." + value)
        or _base_host(value) == _base_host(item)
        for item in dynamic
    )


def _validate_url(url: str, allowed: set[str] | None = None) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise BrowserError("URL must start with http:// or https://")
    if parsed.username or parsed.password:
        raise BrowserError("URLs with credentials are not opened")
    host = parsed.hostname
    if not host_allowed(host, allowed):
        raise BrowserError(f"Хост не входит в allowlist: {host}")
    try:
        addresses = {item[4][0] for item in socket.getaddrinfo(host, None)}
    except OSError as exc:
        raise BrowserError(f"Не удалось разрешить хост: {host}") from exc
    for raw in addresses:
        try:
            address = ipaddress.ip_address(raw)
        except ValueError:
            continue
        if (
            address.is_private
            or address.is_loopback
            or address.is_link_local
            or address.is_reserved
            or address.is_multicast
            or address.is_unspecified
        ):
            raise BrowserError("Локальные и приватные адреса не открываются")
    return parsed.geturl()


def _clean_text(html: str) -> tuple[str, str, list[str]]:
    soup = BeautifulSoup(html, "html.parser")
    title = ""
    if soup.title and soup.title.string:
        title = soup.title.string.strip()
    if not title:
        og = soup.find("meta", attrs={"property": "og:title"})
        if og and og.get("content"):
            title = str(og["content"]).strip()
    for node in soup(["script", "style", "noscript", "svg", "iframe"]):
        node.decompose()
    links: list[str] = []
    for anchor in soup.find_all("a", href=True):
        href = str(anchor.get("href") or "").strip()
        if not href or href.startswith(("#", "javascript:", "mailto:", "tel:", "/")):
            continue
        if href.startswith("http") and href not in links:
            links.append(href)
        if len(links) >= MAX_LINKS:
            break
    body = soup.body or soup
    lines: list[str] = []
    seen: set[str] = set()
    for text in body.stripped_strings:
        value = " ".join(str(text).split())
        if len(value) < 2 or value in seen:
            continue
        seen.add(value)
        lines.append(value)
    return title, "\n".join(lines)[:MAX_TEXT], links


def _run(exe: Path, args: list[str], timeout: int) -> subprocess.CompletedProcess[str]:
    command = [
        str(exe),
        "--headless=new",
        "--disable-gpu",
        "--disable-extensions",
        "--no-first-run",
        "--no-default-browser-check",
        "--hide-scrollbars",
        f"--user-agent={USER_AGENT}",
        "--virtual-time-budget=6000",
        *args,
    ]
    return subprocess.run(
        command,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        check=False,
    )


def open_page(url: str, timeout: int = 45, screenshot: bool = True) -> dict[str, Any]:
    """Open one page without interaction (fast path for a single URL)."""
    target = _validate_url(url)
    exe = browser_path()
    if exe is None:
        raise BrowserError("Не найден Chrome, Chromium или Edge")
    profile = Path(tempfile.mkdtemp(prefix="kova-browser-"))
    shot_path = profile / "page.png"
    try:
        dom = _run(exe, [f"--user-data-dir={profile}", "--dump-dom", target], timeout)
        if dom.returncode != 0 and not dom.stdout.strip():
            raise BrowserError(dom.stderr.strip()[-500:] or "Браузер не открыл страницу")
        title, text, links = _clean_text(dom.stdout)
        shot = b""
        if screenshot:
            try:
                _run(
                    exe,
                    [
                        f"--user-data-dir={profile}",
                        f"--screenshot={shot_path}",
                        "--window-size=1365,900",
                        target,
                    ],
                    timeout,
                )
                if shot_path.is_file():
                    shot = shot_path.read_bytes()
            except (OSError, subprocess.TimeoutExpired):
                shot = b""
        return {
            "url": target,
            "title": title or target,
            "text": text,
            "links": links,
            "screenshot": shot,
        }
    finally:
        shutil.rmtree(profile, ignore_errors=True)


def context_text(page: dict[str, Any]) -> str:
    lines = [
        "## Прочитанная страница",
        f"URL: {page.get('url')}",
        f"Заголовок: {page.get('title')}",
        "",
        str(page.get("text") or "")[:MAX_TEXT],
    ]
    links = page.get("links") or []
    if links:
        lines.extend(["", "Ссылки:", *[f"- {item}" for item in links[:40]]])
    return "\n".join(lines)


class BrowserSession:
    """One Chrome process with a DevTools connection."""

    def __init__(
        self,
        timeout: int = 40,
        allowed: set[str] | None = None,
        headless: bool = True,
        legacy_headless: bool = False,
        screenshots: bool = True,
    ) -> None:
        self.timeout = timeout
        self.allowed = allowed or set()
        self.headless = headless
        self.screenshots = bool(screenshots and headless and not legacy_headless)
        self.profile = Path(tempfile.mkdtemp(prefix="kova-browser-"))
        self.proc: subprocess.Popen[bytes] | None = None
        self.ws: Any = None
        self._id = 0
        self._closed = False
        exe = browser_path()
        if exe is None:
            raise BrowserError("Не найден Chrome, Chromium или Edge")
        args = [
            str(exe),
            "--disable-gpu",
            "--disable-extensions",
            "--no-first-run",
            "--no-default-browser-check",
            "--hide-scrollbars",
            "--remote-debugging-port=0",
            "--remote-allow-origins=*",
            f"--user-agent={USER_AGENT}",
            f"--user-data-dir={self.profile}",
        ]
        if headless:
            args.insert(1, "--headless=old" if legacy_headless else "--headless=new")
        else:
            args.extend(["--window-position=-32000,-32000", "--window-size=1280,900"])
        args.append("about:blank")
        self.proc = subprocess.Popen(
            args,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        self.port = self._wait_port()
        self._connect()

    def _wait_port(self) -> int:
        port_file = self.profile / "DevToolsActivePort"
        for _ in range(150):
            if port_file.is_file():
                try:
                    return int(port_file.read_text(encoding="utf-8").splitlines()[0])
                except (OSError, ValueError, IndexError):
                    pass
            if self.proc is not None and self.proc.poll() is not None:
                raise BrowserError("Браузер завершился при запуске")
            time.sleep(0.1)
        raise BrowserError("Браузер не открыл отладочный порт")

    def _connect(self) -> None:
        endpoint = f"http://127.0.0.1:{self.port}/json/list"
        target: dict[str, Any] | None = None
        for _ in range(40):
            try:
                rows = requests.get(endpoint, timeout=2).json()
                target = next((row for row in rows if row.get("type") == "page"), None)
                if target:
                    break
            except (requests.RequestException, ValueError):
                pass
            time.sleep(0.15)
        if not target or not target.get("webSocketDebuggerUrl"):
            raise BrowserError("Не удалось подключиться к браузеру")
        self.ws = websocket.create_connection(
            target["webSocketDebuggerUrl"],
            timeout=self.timeout,
        )
        self._call("Page.enable")
        self._call("Runtime.enable")

    def _call(self, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        if self.ws is None:
            raise BrowserError("Браузер не подключён")
        self._id += 1
        current = self._id
        self.ws.send(json.dumps({"id": current, "method": method, "params": params or {}}))
        while True:
            message = json.loads(self.ws.recv())
            if message.get("id") == current:
                if "error" in message:
                    raise BrowserError(str(message["error"]))
                return message.get("result", {})

    def _eval(self, expression: str) -> Any:
        result = self._call(
            "Runtime.evaluate",
            {
                "expression": expression,
                "returnByValue": True,
                "awaitPromise": True,
                "userGesture": True,
            },
        )
        if result.get("exceptionDetails"):
            raise BrowserError(str(result["exceptionDetails"].get("text") or "JavaScript error"))
        return result.get("result", {}).get("value")

    def url(self) -> str:
        try:
            return str(self._eval("location.href") or "")
        except BrowserError:
            return ""

    def _wait_ready(self, timeout: float = 15.0) -> None:
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                if self._eval("document.readyState") == "complete":
                    return
            except BrowserError:
                pass
            time.sleep(0.2)
        raise BrowserError("Страница не загрузилась вовремя")

    def _assert_final(self, url: str) -> None:
        if not url or url.startswith("about:"):
            return
        _validate_url(url, self.allowed or None)

    def navigate(self, url: str) -> dict[str, Any]:
        target = _validate_url(url, self.allowed or None)
        self._call("Page.navigate", {"url": target})
        self._wait_ready()
        time.sleep(0.7)
        final = self.url() or target
        self._assert_final(final)
        return self.snapshot(screenshot=False)

    def snapshot(self, screenshot: bool | None = None, text_limit: int = MAX_TEXT) -> dict[str, Any]:
        data = self._eval(
            """(() => {
              const links = [];
              const seen = new Set();
              for (const a of document.querySelectorAll('a[href]')) {
                let url = '';
                try { url = new URL(a.getAttribute('href'), location.href).href; } catch (e) { continue; }
                if (!/^https?:/i.test(url) || seen.has(url)) continue;
                seen.add(url);
                links.push(url);
                if (links.length >= 80) break;
              }
              return {
                url: location.href,
                title: document.title || location.href,
                text: document.body ? document.body.innerText : '',
                links,
              };
            })()"""
        )
        if not isinstance(data, dict):
            raise BrowserError("Не удалось прочитать страницу")
        title = str(data.get("title") or "").strip()
        text = str(data.get("text") or "")[:text_limit]
        links = [str(item) for item in (data.get("links") or []) if item]
        shot = b""
        if screenshot is None:
            screenshot = self.screenshots
        if screenshot:
            try:
                result = self._call("Page.captureScreenshot", {"format": "png"})
                shot = base64.b64decode(str(result.get("data") or ""))
            except (BrowserError, ValueError):
                shot = b""
        return {
            "url": str(data.get("url") or self.url()),
            "title": title or str(data.get("url") or ""),
            "text": text,
            "links": links,
            "screenshot": shot,
        }

    def click_text(self, text: str) -> dict[str, Any]:
        value = json.dumps(text)
        clicked = self._eval(
            f"""(() => {{
              const wanted = String({value}).trim().toLowerCase();
              if (!wanted) return false;
              const nodes = [...document.querySelectorAll('a,button,[role="button"],input[type="submit"],input[type="button"]')];
              const node = nodes.find((item) => {{
                const label = (item.innerText || item.value || item.textContent || '').trim().toLowerCase();
                if (!label || label.length > 120 || !label.includes(wanted)) return false;
                const box = item.getBoundingClientRect();
                const style = getComputedStyle(item);
                return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
              }});
              if (!node) return false;
              node.scrollIntoView({{ block: 'center', inline: 'center' }});
              node.click();
              return true;
            }})()"""
        )
        if not clicked:
            raise BrowserError(f"Не найден элемент: {text}")
        time.sleep(0.8)
        try:
            self._wait_ready(timeout=10)
        except BrowserError:
            pass
        time.sleep(0.4)
        self._assert_final(self.url())
        return self.snapshot()

    def _click_any(self, labels: list[str], include_links: bool = True) -> bool:
        payload = json.dumps([item.lower() for item in labels])
        selector = (
            'button,a,[role="button"],input[type="submit"],input[type="button"]'
            if include_links
            else 'button,[role="button"],input[type="submit"],input[type="button"]'
        )
        return bool(
            self._eval(
                f"""(() => {{
                  const wanted = {payload};
                  const nodes = [...document.querySelectorAll('{selector}')];
                  const node = nodes.find((item) => {{
                    const label = (item.innerText || item.value || item.textContent || '').trim().toLowerCase();
                    if (!label || label.length > 80) return false;
                    if (!wanted.some((value) => label === value || label.includes(value))) return false;
                    const box = item.getBoundingClientRect();
                    const style = getComputedStyle(item);
                    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
                  }});
                  if (!node) return false;
                  node.scrollIntoView({{ block: 'center' }});
                  node.click();
                  return true;
                }})()"""
            )
        )

    def _wait_after_click(self) -> None:
        time.sleep(0.7)
        try:
            self._wait_ready(timeout=8)
        except BrowserError:
            pass
        time.sleep(0.4)
        self._assert_final(self.url())

    def dismiss_consent(self) -> bool:
        clicked = self._click_any(
            [
                "accept all",
                "accept",
                "agree",
                "allow all",
                "принять все",
                "принять",
                "согласен",
                "соглашаюсь",
                "разрешить все",
                "погоджуюсь",
                "прийняти",
            ]
        )
        if clicked:
            self._wait_after_click()
        return clicked

    def expand(self) -> dict[str, Any]:
        self.dismiss_consent()
        before = self.url()
        clicked = self._click_any(
            [
                "show more",
                "load more",
                "view more",
                "see more",
                "показать ещё",
                "показать еще",
                "загрузить ещё",
                "загрузить еще",
            ],
            include_links=False,
        )
        self._wait_after_click()
        if clicked and before and self.url() and self.url() != before:
            self.navigate(before)
        for _ in range(3):
            try:
                self._eval("window.scrollBy(0, Math.max(window.innerHeight * 0.9, 600))")
            except BrowserError:
                break
            time.sleep(0.6)
        return self.snapshot()

    def search(self, query: str, limit: int = MAX_SEARCH_RESULTS) -> dict[str, Any]:
        text = " ".join(str(query or "").split())
        if not text:
            return {"query": "", "engine": "", "url": "", "results": []}
        hl = "ru" if re.search(r"[А-Яа-яІіЇїЄєҐґ]", text) else "en"
        engines = [
            ("duckduckgo", f"https://html.duckduckgo.com/html/?q={quote_plus(text)}", "duckduckgo"),
            ("google", f"https://www.google.com/search?q={quote_plus(text)}&hl={hl}&num=10&gbv=1", "google"),
            ("bing", f"https://www.bing.com/search?q={quote_plus(text)}&setlang={hl}", "bing"),
            ("marginalia", f"https://search.marginalia.nu/search?query={quote_plus(text)}", "marginalia"),
        ]
        last_error = ""
        for engine, url, kind in engines:
            try:
                page = self.navigate(url)
            except BrowserError as exc:
                last_error = str(exc)
                continue
            body = str(page.get("text") or "").lower()
            if "unusual traffic" in body or "captcha" in body or "not a robot" in body:
                last_error = "Поисковик запросил капчу"
                continue
            results = self._parse_search(page.get("url") or url, kind, limit)
            if results:
                return {
                    "query": text,
                    "engine": engine,
                    "url": page.get("url") or url,
                    "results": results,
                }
        return {
            "query": text,
            "engine": "",
            "url": "",
            "results": [],
            "error": last_error or "Поиск не дал результатов",
        }

    def _parse_search(self, url: str, engine: str, limit: int) -> list[dict[str, str]]:
        html = self._eval("document.documentElement.outerHTML") or ""
        soup = BeautifulSoup(str(html), "html.parser")
        rows: list[dict[str, str]] = []
        if engine == "duckduckgo":
            for anchor in soup.select("a.result__a"):
                title = anchor.get_text(" ", strip=True)
                href = str(anchor.get("href") or "")
                if not title or not href:
                    continue
                if href.startswith("//duckduckgo.com/l/"):
                    query = parse_qs(urlparse("https:" + href).query)
                    href = unquote((query.get("uddg") or [href])[0])
                elif href.startswith("/l/"):
                    query = parse_qs(urlparse(urljoin("https://duckduckgo.com", href)).query)
                    href = unquote((query.get("uddg") or [href])[0])
                if not href.startswith("http"):
                    continue
                if "duckduckgo.com/y.js" in href or "ad_domain=" in href:
                    continue
                rows.append({"title": title[:240], "url": href})
                if len(rows) >= limit:
                    break
        elif engine == "google":
            for heading in soup.select("h3"):
                anchor = heading.find_parent("a") or heading.find("a")
                if not anchor:
                    continue
                title = heading.get_text(" ", strip=True)
                href = str(anchor.get("href") or "")
                if not title or not href:
                    continue
                if not href.startswith("http") and "/goto?" not in href and "/url?" not in href:
                    continue
                if title.lower().startswith("ai mode"):
                    continue
                rows.append({"title": title[:240], "url": urljoin("https://www.google.com", href)})
                if len(rows) >= limit:
                    break
        elif engine == "bing":
            for anchor in soup.select("li.b_algo h2 a"):
                title = anchor.get_text(" ", strip=True)
                href = str(anchor.get("href") or "")
                if title and href:
                    rows.append({"title": title[:240], "url": urljoin("https://www.bing.com", href)})
                if len(rows) >= limit:
                    break
        else:
            for anchor in soup.select("a[href]"):
                href = str(anchor.get("href") or "")
                title = anchor.get_text(" ", strip=True)
                if not title or len(title) < 6 or not href.startswith("http"):
                    continue
                if any(part in href for part in ("marginalia-search.com", "archive.org", "github.com/MarginaliaSearch")):
                    continue
                rows.append({"title": title[:240], "url": href})
                if len(rows) >= limit:
                    break
        return rows

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            if self.ws is not None:
                self.ws.close()
        except Exception:
            pass
        if self.proc is not None:
            try:
                if os.name == "nt":
                    subprocess.run(
                        ["taskkill", "/PID", str(self.proc.pid), "/T", "/F"],
                        capture_output=True,
                        timeout=8,
                        check=False,
                    )
                else:
                    self.proc.terminate()
                self.proc.wait(timeout=5)
            except Exception:
                try:
                    self.proc.kill()
                except Exception:
                    pass
        shutil.rmtree(self.profile, ignore_errors=True)

    def __enter__(self) -> "BrowserSession":
        return self

    def __exit__(self, *_: Any) -> None:
        self.close()
def research(
    query: str = "",
    urls: list[str] | None = None,
    max_pages: int = MAX_PAGES,
    click_texts: list[str] | None = None,
) -> dict[str, Any]:
    """Search and/or open up to ``max_pages`` pages in one browser session."""
    urls = [item for item in (urls or []) if item][:max_pages]
    clicks = [str(item).strip() for item in (click_texts or []) if str(item).strip()][:3]
    query = " ".join(str(query or "").split())
    allowed = {urlparse(item).hostname or "" for item in urls}
    result: dict[str, Any] = {
        "query": query,
        "engine": "",
        "search_url": "",
        "results": [],
        "pages": [],
        "error": "",
    }
    targets: list[dict[str, str]] = []
    if urls:
        for item in urls:
            try:
                _validate_url(item)
            except BrowserError as exc:
                result["error"] = f"{item}: {exc}"
                return result
        targets = [{"title": item, "url": item} for item in urls]
    elif query:
        # DuckDuckGo serves an HTML result page to a normal (non-headless)
        # Chrome window. The window is positioned off-screen; no Kova UI is
        # embedded and the process is closed immediately after the search.
        with BrowserSession(headless=True, legacy_headless=True, screenshots=False) as searcher:
            search = searcher.search(query, limit=max_pages + 2)
        if not search.get("results"):
            # Edge/Chrome builds without the legacy headless mode fall back to
            # a short off-screen window; Kova never embeds that window.
            with BrowserSession(headless=False, screenshots=False) as searcher:
                fallback = searcher.search(query, limit=max_pages + 2)
            if fallback.get("results"):
                search = fallback
        result.update(
            {
                "engine": search.get("engine") or "",
                "search_url": search.get("url") or "",
                "results": search.get("results") or [],
            }
        )
        targets = list(search.get("results") or [])
        if not targets:
            result["error"] = str(search.get("error") or "Поиск не дал результатов")
            return result
    else:
        result["error"] = "Нужен запрос или хотя бы одна ссылка"
        return result

    page_allowed = {urlparse(item).hostname or "" for item in urls} if urls else set()
    with BrowserSession(headless=True, allowed=page_allowed) as session:
        seen: set[str] = set()
        opened = 0
        for target in targets:
            if opened >= max_pages:
                break
            href = str(target.get("url") or "")
            if not href:
                continue
            try:
                page = session.navigate(href)
                final_url = str(page.get("url") or href)
                if final_url in seen:
                    continue
                seen.add(final_url)
                clicked: list[str] = []
                for label in clicks:
                    try:
                        page = session.click_text(label)
                        clicked.append(label)
                    except BrowserError:
                        continue
                page = session.expand()
                page["title"] = page.get("title") or target.get("title") or final_url
                page["source_title"] = target.get("title") or ""
                page["clicked"] = clicked
                result["pages"].append(page)
                opened += 1
            except Exception as exc:  # noqa: BLE001 - one page failing must not kill the pass
                result["pages"].append(
                    {
                        "url": href,
                        "title": target.get("title") or href,
                        "text": "",
                        "links": [],
                        "screenshot": b"",
                        "error": str(exc)[:500],
                    }
                )
    return result


def research_context(data: dict[str, Any]) -> str:
    lines = ["## Browser research"]
    if data.get("query"):
        lines.append(f"Запрос: {data['query']}")
    if data.get("engine"):
        lines.append(f"Поиск: {data['engine']} ({data.get('search_url')})")
    results = data.get("results") or []
    if results:
        lines.extend(["", "### Результаты поиска"])
        for index, item in enumerate(results, 1):
            lines.append(f"{index}. {item.get('title')} — {item.get('url')}")
    pages = data.get("pages") or []
    if pages:
        lines.extend(["", "### Открытые страницы"])
        for index, page in enumerate(pages, 1):
            if page.get("error"):
                lines.append(f"{index}. Ошибка: {page.get('url')} — {page.get('error')}")
            else:
                lines.append(f"{index}. {page.get('title')} — {page.get('url')}")
                if page.get("clicked"):
                    lines.append("   Клики: " + ", ".join(str(item) for item in page["clicked"]))
    if data.get("error"):
        lines.extend(["", f"Ошибка: {data['error']}"])
    return "\n".join(lines)
