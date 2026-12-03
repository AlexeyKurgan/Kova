"""Small headless-browser helper for user-supplied URLs.

Kova uses a locally installed Chromium/Edge in headless mode. It does not
download a second browser. The helper extracts readable text, links and a
screenshot so any chat provider can answer from a real page.
"""
from __future__ import annotations

import ipaddress
import os
import shutil
import socket
import subprocess
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from bs4 import BeautifulSoup

MAX_TEXT = 24_000
MAX_LINKS = 60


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


def _validate_url(url: str) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise BrowserError("URL must start with http:// or https://")
    host = parsed.hostname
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
