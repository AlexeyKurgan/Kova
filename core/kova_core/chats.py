import base64
import json
import queue
import re
import shutil
import subprocess
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .agents.providers import build_command, get_provider, provider_env
from .agents.cli_output import parse_output, stream_display
from .agents.model_catalog import apply_effort
from .agents.activity import extract_activity
from .agents.chat_safety import harden_chat_args, prepare_chat_env
from .agents.app_guide import KOVA_APP_GUIDE
from .agents.api_provider import run_chat as run_api_chat
from .agents.usage import token_total
from .domain.ids import new_id
from .i18n import get_language
from .security.secrets import get_secret
from .security.egress import EgressGuard, apply_guard_env, egress_hosts
from .security.job import ProcessJail, kill_process_group, spawn_kwargs
from .storage.projects import load_project

LOCK = threading.Lock()
PROCESSES: dict[str, subprocess.Popen[str]] = {}
URL_RE = re.compile(r"https?://[^\s<>()\[\]{}]+", re.IGNORECASE)
RESEARCH_RE = re.compile(r"^/research\b", re.IGNORECASE)
CLICK_RE = re.compile(
    r"(?:нажми|нажать|click)\s+(?:на\s+)?"
    r"(?:кнопку|кнопка|кнопке|button|link|ссылку|ссылке)?\s*"
    r"[\u00ab\u201c\u0022\u0027]([^\u00bb\u201d\u0022\u0027]{1,80})"
    r"[\u00bb\u201d\u0022\u0027]",
    re.IGNORECASE,
)
MAX_BROWSER_URLS = 5


def _research_rows(browser: Any, data: dict[str, Any]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    summary = browser.research_context(data).encode("utf-8")
    label = str(data.get("query") or "provided URLs")[:100]
    rows.append(
        {
            "name": f"Web research: {label}",
            "mime": "text/markdown",
            "data": base64.b64encode(summary).decode("ascii"),
            "source_url": str(data.get("search_url") or ""),
        }
    )
    for page in data.get("pages") or []:
        url = str(page.get("url") or "")
        title = str(page.get("title") or url)
        if page.get("error") and not page.get("text"):
            body = f"Не удалось открыть {url}: {page.get('error')}".encode("utf-8")
            rows.append(
                {
                    "name": f"Web: ошибка · {title[:90]}",
                    "mime": "text/markdown",
                    "data": base64.b64encode(body).decode("ascii"),
                    "source_url": url,
                }
            )
            continue
        lines = [
            "## Прочитанная страница",
            f"URL: {url}",
            f"Заголовок: {title}",
            "",
            str(page.get("text") or ""),
        ]
        links = page.get("links") or []
        if links:
            lines.extend(["", "Ссылки:", *[f"- {item}" for item in links[:30]]])
        body = "\n".join(lines).encode("utf-8")
        rows.append(
            {
                "name": f"Web: {title[:100]}",
                "mime": "text/markdown",
                "data": base64.b64encode(body).decode("ascii"),
                "source_url": url,
            }
        )
        shot = page.get("screenshot") or b""
        if shot:
            rows.append(
                {
                    "name": f"Web screenshot: {title[:90]}.png",
                    "mime": "image/png",
                    "data": base64.b64encode(shot).decode("ascii"),
                    "source_url": url,
                }
            )
    return rows


def _research_prompt(text: str) -> str:
    body = RESEARCH_RE.sub("", text or "", count=1)
    body = CLICK_RE.sub("", body)
    body = " ".join(URL_RE.sub("", body).split()).strip(" ,;")
    return body or "Исследуй приложенные страницы и ответь по фактам."


def _browser_attachments(text: str) -> list[dict[str, Any]]:
    """Read one page or run a multi-page research pass before the provider.

    A single pasted URL uses the fast one-shot reader. ``/research`` and several
    pasted URLs use a persistent Chrome session with search, scroll and expand.
    The result is attached as text and screenshots so every provider, including
    CLI providers without browser tools, answers from real pages.
    """
    from . import browser

    raw = text or ""
    research = bool(RESEARCH_RE.match(raw.strip()))
    urls: list[str] = []
    for match in URL_RE.findall(raw):
        value = match.rstrip(".,;:!?")
        if value not in urls:
            urls.append(value)
        if len(urls) >= MAX_BROWSER_URLS:
            break
    if browser.browser_path() is None:
        return []
    if research or len(urls) > 1:
        try:
            data = browser.research(
                query="" if urls else _research_prompt(raw),
                urls=urls,
                max_pages=4,
                click_texts=[match.group(1).strip() for match in CLICK_RE.finditer(raw)],
            )
            return _research_rows(browser, data)
        except Exception as exc:  # noqa: BLE001 - research failures are advisory
            return [
                {
                    "name": "Web research: ошибка",
                    "mime": "text/markdown",
                    "data": base64.b64encode(
                        f"Не удалось провести исследование: {exc}".encode("utf-8")
                    ).decode("ascii"),
                    "source_url": urls[0] if urls else "",
                }
            ]
    if not urls:
        return []
    rows: list[dict[str, Any]] = []
    for url in urls[:2]:
        try:
            page = browser.open_page(url, timeout=35)
            body = browser.context_text(page).encode("utf-8")
            rows.append(
                {
                    "name": f"Web: {str(page.get('title') or url)[:100]}",
                    "mime": "text/markdown",
                    "data": base64.b64encode(body).decode("ascii"),
                    "source_url": url,
                }
            )
            shot = page.get("screenshot") or b""
            if shot:
                rows.append(
                    {
                        "name": f"Web screenshot: {str(page.get('title') or url)[:90]}.png",
                        "mime": "image/png",
                        "data": base64.b64encode(shot).decode("ascii"),
                        "source_url": url,
                    }
                )
        except Exception as exc:  # noqa: BLE001 - browser failures are advisory
            body = f"Не удалось открыть {url}: {exc}".encode("utf-8")
            rows.append(
                {
                    "name": "Web: ошибка загрузки",
                    "mime": "text/markdown",
                    "data": base64.b64encode(body).decode("ascii"),
                    "source_url": url,
                }
            )
    return rows
MAX_CONTEXT_TASKS = 40
MAX_HISTORY = 14
MAX_PROMPT_CHARS = 24_000
MAX_ACTIONS = 3
MAX_ATTACHMENTS = 20
MAX_ATTACHMENT_BYTES = 12_000_000
MAX_ATTACHMENT_TOTAL = 60_000_000
MAX_ATTACHMENT_TEXT = 20_000
SUBSCRIBERS: dict[str, set[queue.Queue[str]]] = {}
GLOBAL_SUBSCRIBERS: set[queue.Queue[str]] = set()


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def chats_dir(hub: Path) -> Path:
    return hub / "chats"


def _file(hub: Path, chat_id: str) -> Path:
    return chats_dir(hub) / f"{chat_id}.json"


def _save(hub: Path, chat: dict[str, Any]) -> dict[str, Any]:
    path = _file(hub, str(chat["id"]))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(chat, ensure_ascii=False, indent=2) + chr(10),
        encoding="utf-8",
    )
    _publish(str(chat["id"]))
    return chat


def _publish(chat_id: str) -> None:
    for subscriber in list(SUBSCRIBERS.get(chat_id, set())):
        try:
            subscriber.put_nowait(chat_id)
        except queue.Full:
            pass
    for subscriber in list(GLOBAL_SUBSCRIBERS):
        try:
            subscriber.put_nowait(chat_id)
        except queue.Full:
            pass


def subscribe(chat_id: str) -> queue.Queue[str]:
    subscriber: queue.Queue[str] = queue.Queue(maxsize=100)
    SUBSCRIBERS.setdefault(chat_id, set()).add(subscriber)
    return subscriber


def unsubscribe(chat_id: str, subscriber: queue.Queue[str]) -> None:
    subscribers = SUBSCRIBERS.get(chat_id)
    if subscribers is not None:
        subscribers.discard(subscriber)
        if not subscribers:
            SUBSCRIBERS.pop(chat_id, None)


def subscribe_all() -> queue.Queue[str]:
    subscriber: queue.Queue[str] = queue.Queue(maxsize=100)
    GLOBAL_SUBSCRIBERS.add(subscriber)
    return subscriber


def unsubscribe_all(subscriber: queue.Queue[str]) -> None:
    GLOBAL_SUBSCRIBERS.discard(subscriber)


def attachments_dir(hub: Path, chat_id: str) -> Path:
    return chats_dir(hub) / "attachments" / chat_id


def _attachment_kind(mime: str, name: str = "") -> str:
    value = (mime or "").lower()
    suffix = Path(name).suffix.lower()
    if value.startswith("image/") or suffix in {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"}:
        return "image"
    if value.startswith("video/") or suffix in {".mp4", ".webm", ".mov", ".mkv", ".avi"}:
        return "video"
    if value.startswith("text/") or value in {"application/json", "application/xml"}:
        return "text"
    if suffix in {
        ".txt", ".md", ".markdown", ".json", ".jsonl", ".yaml", ".yml",
        ".toml", ".ini", ".cfg", ".csv", ".tsv", ".cs", ".lua", ".luau",
        ".py", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".html",
        ".css", ".scss", ".less", ".glsl", ".hlsl", ".shader", ".xml",
        ".java", ".kt", ".kts", ".rs", ".go", ".rb", ".php", ".swift",
        ".sql", ".vue", ".svelte", ".dart", ".sh", ".ps1", ".bat",
        ".dockerfile", ".gitignore", ".env.example",
    }:
        return "text"
    return "file"


def _source_url(value: Any) -> str:
    text = str(value or "").strip()
    if len(text) > 2048 or not text.lower().startswith(("http://", "https://")):
        return ""
    return text


def save_attachments(
    hub: Path,
    chat_id: str,
    items: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    total = 0
    directory = attachments_dir(hub, chat_id)
    for item in items[:MAX_ATTACHMENTS]:
        name = str(item.get("name") or "file").strip()[:160] or "file"
        mime = str(item.get("mime") or "").strip()[:120]
        raw = str(item.get("data") or "")
        if "," in raw and raw.lstrip().startswith("data:"):
            raw = raw.split(",", 1)[1]
        try:
            payload = base64.b64decode(raw, validate=False)
        except (ValueError, TypeError):
            continue
        if not payload or len(payload) > MAX_ATTACHMENT_BYTES:
            continue
        if total + len(payload) > MAX_ATTACHMENT_TOTAL:
            continue
        total += len(payload)
        attachment_id = new_id("att")
        suffix = Path(name).suffix.lower()
        if len(suffix) > 12 or any(ch in suffix for ch in "/\\"):
            suffix = ""
        directory.mkdir(parents=True, exist_ok=True)
        target = directory / f"{attachment_id}{suffix}"
        try:
            target.write_bytes(payload)
        except OSError:
            continue
        kind = _attachment_kind(mime, name)
        text = ""
        if kind == "text":
            try:
                text = payload.decode("utf-8", errors="replace")[:MAX_ATTACHMENT_TEXT]
            except (ValueError, UnicodeError):
                text = ""
        rows.append(
            {
                "id": attachment_id,
                "name": name,
                "mime": mime,
                "kind": kind,
                "size": len(payload),
                "path": target.relative_to(hub).as_posix(),
                "text": text,
                "source_url": _source_url(item.get("source_url")),
            }
        )
    return rows


def find_attachment(
    hub: Path,
    chat_id: str,
    attachment_id: str,
) -> tuple[dict[str, Any], Path] | None:
    chat = get_chat(hub, chat_id)
    if chat is None:
        return None
    for message in chat.get("messages") or []:
        for attachment in message.get("attachments") or []:
            if attachment.get("id") == attachment_id:
                path = Path(str(attachment.get("path") or ""))
                if not path.is_absolute():
                    path = hub / path
                if path.is_file() and hub.resolve() in path.resolve().parents:
                    return attachment, path
                return None
    return None


def _message_media(hub: Path, chat: dict[str, Any]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    messages = chat.get("messages") or []
    if not messages:
        return rows
    latest = messages[-1]
    for attachment in latest.get("attachments") or []:
        path = Path(str(attachment.get("path") or ""))
        if not path.is_absolute():
            path = hub / path
        if not path.is_file() or attachment.get("kind") not in {"image", "video"}:
            continue
        try:
            data = base64.b64encode(path.read_bytes()).decode("ascii")
        except OSError:
            continue
        rows.append(
            {
                "kind": attachment.get("kind"),
                "mime": attachment.get("mime") or "",
                "data": data,
            }
        )
    return rows


def list_chats(hub: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    directory = chats_dir(hub)
    if not directory.is_dir():
        return rows
    for path in directory.glob("chat_*.json"):
        try:
            chat = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(chat, dict):
            continue
        chat = _clean_chat(chat)
        messages = chat.get("messages") or []
        rows.append(
            {
                "id": chat.get("id"),
                "title": chat.get("title") or "Новый чат",
                "scope": chat.get("scope") or "project",
                "task_id": chat.get("task_id") or "",
                "provider_id": chat.get("provider_id") or "",
                "model": chat.get("model") or "",
                "status": chat.get("status") or "idle",
                "updated_at": chat.get("updated_at") or "",
                "message_count": len(messages),
                "last_message": str(messages[-1].get("content") or "")[:160] if messages else "",
                "used_tokens": int(chat.get("used_tokens") or 0),
            }
        )
    rows.sort(key=lambda row: str(row.get("updated_at") or ""), reverse=True)
    return rows


def get_chat(hub: Path, chat_id: str) -> dict[str, Any] | None:
    try:
        payload = json.loads(_file(hub, chat_id).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return _clean_chat(payload) if isinstance(payload, dict) else None


def _clean_chat(chat: dict[str, Any]) -> dict[str, Any]:
    for message in chat.get("messages") or []:
        if message.get("role") != "assistant":
            continue
        content = str(message.get("content") or "")
        stripped = content.lstrip()
        if not stripped.startswith("{") or '"type"' not in stripped:
            continue
        try:
            display = parse_output(
                content,
                {"output_mode": "jsonl-auto"},
            ).get("display") or ""
        except Exception:
            display = ""
        if display.strip() and display.strip() != content.strip():
            message["content"] = display.strip()
    return chat


def create_chat(
    hub: Path,
    title: str = "",
    scope: str = "project",
    task_id: str = "",
    provider_id: str = "",
    model: str = "",
    effort: str = "auto",
    task_ids: list[str] | None = None,
) -> dict[str, Any]:
    chat = {
        "id": new_id("chat"),
        "title": title.strip() or "Новый чат",
        "scope": "task" if scope == "task" and task_id else "project",
        "task_id": task_id if scope == "task" else "",
        "task_ids": list(task_ids or ([task_id] if scope == "task" and task_id else [])),
        "provider_id": provider_id,
        "model": model,
        "effort": effort if effort in {"auto", "low", "medium", "high"} else "auto",
        "external_paths": [],
        "status": "idle",
        "streaming_output": "",
        "activity": [],
        "run_started_at": "",
        "error": "",
        "messages": [],
        "created_at": _now(),
        "updated_at": _now(),
    }
    with LOCK:
        _save(hub, chat)
    return chat


def update_chat(hub: Path, chat_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
    with LOCK:
        chat = get_chat(hub, chat_id)
        if chat is None:
            return None
        for key in ("title", "provider_id", "model", "scope", "task_id", "effort", "task_ids"):
            if key in payload:
                chat[key] = payload[key]
        if "external_paths" in payload:
            paths: list[str] = []
            for raw in (payload.get("external_paths") or [])[:8]:
                text = str(raw).strip().strip('"')
                if not text:
                    continue
                candidate = Path(text).expanduser()
                if not candidate.is_absolute():
                    continue
                try:
                    resolved = candidate.resolve()
                except (OSError, ValueError):
                    continue
                if resolved.is_dir() and str(resolved) not in paths:
                    paths.append(str(resolved))
            chat["external_paths"] = paths
        if "task_ids" in payload and isinstance(chat.get("task_ids"), list):
            chat["task_ids"] = [str(item) for item in chat["task_ids"] if str(item).strip()]
        elif "task_id" in payload:
            task_id = str(chat.get("task_id") or "")
            chat["task_ids"] = [task_id] if task_id else []
        if chat.get("scope") != "task":
            chat["task_id"] = ""
            chat["task_ids"] = []
        chat["updated_at"] = _now()
        _save(hub, chat)
        return chat


def delete_chat(hub: Path, chat_id: str) -> bool:
    with LOCK:
        chat = get_chat(hub, chat_id)
        if chat is None:
            return False
        _file(hub, chat_id).unlink(missing_ok=True)
        shutil.rmtree(attachments_dir(hub, chat_id), ignore_errors=True)
        _publish(chat_id)
        return True


def _append(chat: dict[str, Any], role: str, content: str, **extra: Any) -> dict[str, Any]:
    message = {
        "id": new_id("msg"),
        "role": role,
        "content": content,
        "created_at": _now(),
        **extra,
    }
    chat.setdefault("messages", []).append(message)
    chat["updated_at"] = _now()
    return message


def _task_context(hub: Path, chat: dict[str, Any]) -> str:
    from .storage.assets import list_assets
    from .storage.projects import load_project
    from .storage.tasks import get_task, list_tasks

    project = load_project(hub)
    rows = list_tasks(hub)
    lines = [
        f"Проект: {project.name}",
        f"Движок: {project.engine.value}",
        "",
        "Задачи:",
    ]
    upcoming: list[str] = []
    for task in rows[:MAX_CONTEXT_TASKS]:
        done = sum(1 for item in task.criteria if item.done)
        criteria = [item.text.strip() for item in task.criteria if item.text.strip()]
        shown = criteria[:5]
        criteria_text = "; ".join(shown)
        if len(criteria) > len(shown):
            criteria_text += f"; … ещё {len(criteria) - len(shown)}"
        line = (
            f"- [{task.id}] {task.title} [{task.status.value}] · {task.type.value} · "
            f"модуль: {task.module or '—'} · критерии {done}/{len(task.criteria)}"
            f"{': ' + criteria_text if criteria_text else ': не заданы'} · "
            f"{task.goal[:180]}"
        )
        if task.depends_on:
            line += f" · зависит от: {', '.join(task.depends_on[:8])}"
        if task.next_step:
            line += f" · следующий шаг: {task.next_step[:140]}"
            upcoming.append(f"{task.title}: {task.next_step[:140]}")
        lines.append(line)
    if not rows:
        lines.append("- задач пока нет")
    modules = sorted({task.module.strip() for task in rows if task.module.strip()})
    if modules:
        lines.append("Модули задач: " + ", ".join(modules[:30]))
    if upcoming:
        lines += ["", "Ближайшие шаги:"]
        lines += [f"- {item}" for item in upcoming[:8]]
    assets = list_assets(hub)
    lines.append("")
    lines.append(f"Ассеты: {len(assets)}")
    for asset in assets[:12]:
        lines.append(f"- {asset.name} · {asset.type.value} · {asset.engine.value}")
    if chat.get("scope") == "task":
        selected_ids = [
            str(item)
            for item in (chat.get("task_ids") or [])
            if str(item).strip()
        ]
        if not selected_ids and chat.get("task_id"):
            selected_ids = [str(chat["task_id"])]
        for task_id in selected_ids[:8]:
            task = get_task(hub, task_id)
            if task is None:
                continue
            lines += [
                "",
                f"Выбранная задача: {task.title} [{task.id}]",
                f"Модуль: {task.module or '—'}",
                f"Тип: {task.type.value} · движок: {task.engine.value}",
                f"Цель: {task.goal}",
                f"Статус: {task.status.value}",
                "Критерии:",
            ]
            for criterion in task.criteria:
                lines.append(f"- [{'x' if criterion.done else ' '}] {criterion.text}")
            if task.constraints:
                lines.append("Ограничения:")
                lines += [f"- {item}" for item in task.constraints]
            if task.skills:
                lines.append(f"Скиллы: {', '.join(task.skills)}")
            if task.next_step:
                lines.append(f"Следующий шаг: {task.next_step}")
    try:
        from . import project_memory

        brief = str(project_memory.snapshot(hub).get("brief") or "").strip()
        if brief:
            lines += ["", "Память проекта:", brief]
    except (OSError, ValueError):
        pass
    return "\n".join(lines)

def _context_refs_text(hub: Path, chat: dict[str, Any]) -> str:
    from .storage.assets import list_assets
    from .storage.tasks import get_task

    refs: list[dict[str, Any]] = []
    for message in reversed(chat.get("messages") or []):
        if message.get("role") == "user":
            refs = list(message.get("context_refs") or [])
            break
    if not refs:
        return ""
    root = hub.parent.resolve()
    lines: list[str] = ["## Явно добавленный контекст"]
    used = 0
    for ref in refs[:20]:
        kind = str(ref.get("kind") or "")
        ref_id = str(ref.get("id") or "")
        if not ref_id:
            continue
        block = ""
        if kind == "task":
            task = get_task(hub, ref_id)
            if task is None:
                block = f"### Задача {ref_id}\nне найдена"
            else:
                block = (
                    f"### Задача: {task.title}\n"
                    f"Статус: {task.status.value} · тип: {task.type.value} · движок: {task.engine.value}\n"
                    f"Цель: {task.goal}\n"
                )
                if task.criteria:
                    block += "Критерии:\n" + "\n".join(
                        f"- [{'x' if item.done else ' '}] {item.text}" for item in task.criteria
                    ) + "\n"
                if task.next_step:
                    block += f"Следующий шаг: {task.next_step}\n"
        elif kind == "asset":
            asset = next((item for item in list_assets(hub) if item.id == ref_id), None)
            if asset is None:
                block = f"### Ассет {ref_id}\nне найден"
            else:
                block = (
                    f"### Ассет: {asset.name}\n"
                    f"Тип: {asset.type.value} · движок: {asset.engine.value}\n"
                    f"Путь: {asset.path}\n"
                )
                if asset.license:
                    block += f"Лицензия: {asset.license}\n"
        elif kind == "file":
            try:
                path = (root / ref_id).resolve()
                path.relative_to(root)
            except (OSError, ValueError):
                block = f"### Файл {ref_id}\nвне проекта или недоступен"
            else:
                if not path.is_file():
                    block = f"### Файл {ref_id}\nне найден"
                else:
                    try:
                        content = path.read_text(encoding="utf-8", errors="replace")[:12_000]
                    except OSError:
                        content = ""
                    block = f"### Файл: {ref_id}\n```\n{content}\n```"
        if not block:
            continue
        if used + len(block) > 30_000:
            break
        lines.append(block)
        used += len(block)
    return "\n\n".join(lines) if len(lines) > 1 else ""


def _history(chat: dict[str, Any], budget: int) -> str:
    blocks: list[str] = []
    used = 0
    tail = (chat.get("messages") or [])[-MAX_HISTORY:]
    for index, message in enumerate(reversed(tail)):
        role = "Пользователь" if message.get("role") == "user" else "Ассистент"
        content = str(message.get("raw_content") or message.get("content") or "")
        for attachment in message.get("attachments") or []:
            content += (
                chr(10)
                + f"[Вложение: {attachment.get('name')} "
                + f"({attachment.get('mime')}) · {attachment.get('path')}]"
            )
            text = str(attachment.get("text") or "")
            if text:
                content += chr(10) + text[:8_000]
        content = content[:12_000] if index == 0 else content[:2_000]
        block = f"{role}: {content}"
        if used + len(block) + 2 > budget:
            if index == 0:
                room = budget - used - len(role) - 2
                if room > 0:
                    blocks.append(f"{role}: {content[:room]}")
            break
        blocks.append(block)
        used += len(block) + 2
    return (chr(10) * 2).join(reversed(blocks))


def _actions_hint() -> str:
    fence = chr(96) * 3
    nl = chr(10)
    return (
        " Если пользователь просит создать или обновить задачу, создать модуль, "
        "запустить агента или автопилот, предложи действие отдельным блоком в конце ответа:"
        + nl + nl
        + fence + "kova-action" + nl
        + '{"action":"create_task","title":"...","goal":"...","criteria":["..."],"type":"model|animation|effect|texture|code|level|export|design|document","module":"..."}' + nl
        + fence + nl + nl
        + "Доступные действия: create_task (title, goal, criteria, type, module), "
        + "update_task (task_id, title, goal, criteria, module, depends_on, next_step, status: draft|ready), "
        + "start_agent_run (task_id, provider_id, message, model), "
        + "update_project_settings (max_parallel_runs: 1-4; изоляция, лимиты и сетевые настройки меняются только вручную), "
        + "update_project_profile (kind, summary, stack, validation, packs, notes), "
        + "start_autopilot (module, implementer_provider, implementer_model?, reviewer_provider, reviewer_model?, max_rounds: 1-3), "
        + "schedule_autopilot (module, implementer_provider, implementer_model?, reviewer_provider, reviewer_model?, max_rounds: 1-3, start_at: HH:MM), "
        + "plan_module (module, goal, planner_provider, planner_model?, implementer_provider?, implementer_model?, reviewer_provider?, reviewer_model?, "
        + "max_rounds: 1-3, start_at: HH:MM). plan_module создаёт новый модуль планировщиком; "
        + "если указаны исполнитель и ревьюер, автопилот запускается сразу, а со start_at — по расписанию." + nl
        + "Пример создания модуля:" + nl + nl
        + fence + "kova-action" + nl
        + '{"action":"plan_module","module":"Billing","goal":"Add subscription billing with invoices and payments.",'
        + '"planner_provider":"gemini","implementer_provider":"opencode","reviewer_provider":"codex","max_rounds":2}' + nl
        + fence + nl + nl
        + "Пример запуска автопилота:" + nl + nl
        + fence + "kova-action" + nl
        + '{"action":"start_autopilot","module":"Auth","implementer_provider":"opencode","reviewer_provider":"codex","max_rounds":2}' + nl
        + fence + nl + nl
        + "Пример расписания автопилота:" + nl + nl
        + fence + "kova-action" + nl
        + '{"action":"schedule_autopilot","module":"Auth","implementer_provider":"opencode","reviewer_provider":"codex","max_rounds":2,"start_at":"10:00"}' + nl
        + fence + nl
        + "Если пользователь просит настроить проект или изменить настройки, предложи "
        + "update_project_settings отдельным блоком. Не утверждай, что настройка уже изменена: "
        + "Kova применит её только после подтверждения пользователя."
    )


def _parse_actions(text: str) -> tuple[str, list[dict[str, Any]]]:
    actions: list[dict[str, Any]] = []
    pattern = re.compile(r"```kova-action\s*(\{.*?\})\s*```", re.DOTALL)
    for match in pattern.finditer(text):
        if len(actions) >= MAX_ACTIONS:
            break
        try:
            payload = json.loads(match.group(1))
        except ValueError:
            continue
        if not isinstance(payload, dict):
            continue
        kind = str(payload.get("action") or "").strip()
        if kind not in {
            "create_task",
            "update_task",
            "start_agent_run",
            "update_project_settings",
            "start_autopilot",
            "schedule_autopilot",
            "plan_module",
            "update_project_profile",
        }:
            continue
        if kind == "create_task":
            title = str(payload.get("title") or "").strip()[:200]
            if not title:
                continue
            data: dict[str, Any] = {
                "title": title,
                "goal": str(payload.get("goal") or "").strip()[:4000],
                "criteria": [
                    str(item).strip()[:300]
                    for item in (payload.get("criteria") or [])
                    if str(item).strip()
                ][:20],
                "type": str(payload.get("type") or "code").strip(),
            }
        elif kind == "update_task":
            task_id = str(payload.get("task_id") or "").strip()
            if not task_id:
                continue
            data = {"task_id": task_id}
            for key in ("title", "goal", "next_step"):
                value = payload.get(key)
                if isinstance(value, str) and value.strip():
                    data[key] = value.strip()[:4000]
            if "status" in payload:
                status = str(payload.get("status") or "").strip()
                if status in {"draft", "ready"}:
                    data["status"] = status
            if "module" in payload:
                data["module"] = str(payload.get("module") or "").strip()[:120]
            if isinstance(payload.get("criteria"), list):
                data["criteria"] = [
                    str(item).strip()[:300]
                    for item in payload["criteria"]
                    if str(item).strip()
                ][:20]
            if isinstance(payload.get("depends_on"), list):
                data["depends_on"] = list(
                    dict.fromkeys(
                        str(item).strip()
                        for item in payload["depends_on"]
                        if str(item).strip()
                    )
                )[:40]
        elif kind == "update_project_settings":
            data = {}
            if payload.get("max_parallel_runs") is not None:
                try:
                    data["max_parallel_runs"] = max(
                        1, min(4, int(payload["max_parallel_runs"]))
                    )
                except (TypeError, ValueError):
                    pass
            if not data:
                continue
        elif kind == "update_project_profile":
            data = {}
            kind_value = str(payload.get("kind") or "").strip().lower()
            if kind_value in {
                "game",
                "web",
                "ecommerce",
                "app",
                "tool",
                "library",
                "other",
            }:
                data["kind"] = kind_value
            if "summary" in payload:
                data["summary"] = str(payload.get("summary") or "").strip()[:2000]
            for key, limit in (("stack", 120), ("validation", 500)):
                value = payload.get(key)
                if isinstance(value, dict):
                    data[key] = {
                        str(name).strip()[:60]: str(item).strip()[:limit]
                        for name, item in value.items()
                        if str(name).strip() and str(item).strip()
                    }
            if isinstance(payload.get("packs"), list):
                data["packs"] = list(
                    dict.fromkeys(
                        str(item).strip()
                        for item in payload["packs"]
                        if str(item).strip()
                    )
                )[:50]
            if "notes" in payload:
                data["notes"] = str(payload.get("notes") or "").strip()[:4000]
            if not data:
                continue
        elif kind == "plan_module":
            module = str(payload.get("module") or "").strip()[:120]
            goal = str(payload.get("goal") or "").strip()[:6000]
            planner = str(payload.get("planner_provider") or "").strip()
            if not module or not goal or not planner:
                continue
            data = {
                "module": module,
                "goal": goal,
                "planner_provider": planner,
                "planner_model": str(payload.get("planner_model") or "").strip(),
            }
            implementer = str(payload.get("implementer_provider") or "").strip()
            reviewer = str(payload.get("reviewer_provider") or "").strip()
            if implementer and reviewer:
                data["implementer_provider"] = implementer
                data["implementer_model"] = str(
                    payload.get("implementer_model") or ""
                ).strip()
                data["reviewer_provider"] = reviewer
                data["reviewer_model"] = str(
                    payload.get("reviewer_model") or ""
                ).strip()
                try:
                    data["max_rounds"] = max(
                        1, min(3, int(payload.get("max_rounds") or 2))
                    )
                except (TypeError, ValueError):
                    data["max_rounds"] = 2
                start_at = str(payload.get("start_at") or "").strip()
                if start_at:
                    if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", start_at):
                        continue
                    data["start_at"] = start_at
        elif kind in {"start_autopilot", "schedule_autopilot"}:
            module = str(payload.get("module") or "").strip()[:200]
            implementer = str(payload.get("implementer_provider") or "").strip()
            reviewer = str(payload.get("reviewer_provider") or "").strip()
            if not module or not implementer or not reviewer:
                continue
            try:
                rounds = max(1, min(3, int(payload.get("max_rounds") or 2)))
            except (TypeError, ValueError):
                rounds = 2
            data = {
                "module": module,
                "implementer_provider": implementer,
                "implementer_model": str(payload.get("implementer_model") or "").strip(),
                "reviewer_provider": reviewer,
                "reviewer_model": str(payload.get("reviewer_model") or "").strip(),
                "max_rounds": rounds,
            }
            if kind == "schedule_autopilot":
                start_at = str(payload.get("start_at") or "").strip()
                if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", start_at):
                    continue
                data["start_at"] = start_at
        else:
            task_id = str(payload.get("task_id") or "").strip()
            if not task_id:
                continue
            data = {
                "task_id": task_id,
                "provider_id": str(payload.get("provider_id") or "").strip(),
                "message": str(payload.get("message") or "").strip()[:8000],
                "model": str(payload.get("model") or "").strip(),
            }
        actions.append(
            {
                "id": new_id("act"),
                "type": kind,
                "payload": data,
                "status": "pending",
                "result": {},
                "error": "",
            }
        )
    clean = pattern.sub("", text).strip()
    return clean, actions


def _enrich_actions(hub: Path, actions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    from .storage.projects import load_project
    from .storage.tasks import get_task, list_tasks

    def task_title(task_id: str) -> str:
        task = get_task(hub, task_id)
        return task.title if task else task_id

    for action in actions:
        kind = str(action.get("type") or "")
        payload = action.get("payload") or {}
        preview: dict[str, Any] = {"kind": kind}
        try:
            if kind == "update_task":
                task = get_task(hub, str(payload.get("task_id") or ""))
                if task is None:
                    preview = {"kind": kind, "error": "задача не найдена"}
                else:
                    labels = {
                        "title": "Название",
                        "goal": "Цель",
                        "next_step": "Следующий шаг",
                        "module": "Модуль",
                        "status": "Статус",
                    }
                    changes = []
                    for key, label in labels.items():
                        if key not in payload:
                            continue
                        before = getattr(task, key)
                        if key == "status":
                            before = task.status.value
                        after = payload.get(key)
                        if str(before or "") == str(after or ""):
                            continue
                        changes.append(
                            {
                                "field": label,
                                "before": str(before or "—"),
                                "after": str(after or "—"),
                            }
                        )
                    previous_criteria = [item.text for item in task.criteria]
                    if isinstance(payload.get("criteria"), list):
                        next_criteria = [
                            str(item).strip()
                            for item in payload["criteria"]
                            if str(item).strip()
                        ]
                        changes.append(
                            {
                                "field": "Критерии",
                                "before": f"{len(previous_criteria)} шт.",
                                "after": f"{len(next_criteria)} шт.",
                            }
                        )
                        preview["criteria"] = {
                            "added": [
                                item
                                for item in next_criteria
                                if item not in previous_criteria
                            ][:12],
                            "removed": [
                                item
                                for item in previous_criteria
                                if item not in next_criteria
                            ][:12],
                        }
                    if isinstance(payload.get("depends_on"), list):
                        before_deps = [task_title(item) for item in task.depends_on]
                        after_deps = [
                            task_title(str(item))
                            for item in payload["depends_on"]
                            if str(item).strip()
                        ]
                        if before_deps != after_deps:
                            changes.append(
                                {
                                    "field": "Зависимости",
                                    "before": ", ".join(before_deps) or "—",
                                    "after": ", ".join(after_deps) or "—",
                                }
                            )
                    preview["task"] = {"id": task.id, "title": task.title}
                    preview["changes"] = changes
            elif kind == "update_project_settings":
                project = load_project(hub)
                current = {
                    "isolation": project.isolation.value,
                    "max_parallel_runs": project.max_parallel_runs,
                    "local_only": "включён" if project.local_only else "выключен",
                    "egress_guard": "включён" if project.egress_guard else "выключен",
                    "token_budget": project.token_budget,
                }
                labels = {
                    "isolation": "Изоляция",
                    "max_parallel_runs": "Параллельных запусков",
                    "local_only": "Локальный режим",
                    "egress_guard": "Сетевой щит",
                    "token_budget": "Лимит токенов",
                }
                changes = []
                for key, label in labels.items():
                    if key not in payload:
                        continue
                    before = current[key]
                    after = payload[key]
                    if key in {"local_only", "egress_guard"}:
                        after = "включён" if after else "выключен"
                    if str(before) != str(after):
                        changes.append(
                            {
                                "field": label,
                                "before": str(before),
                                "after": str(after),
                            }
                        )
                preview["changes"] = changes
            elif kind in {"start_autopilot", "schedule_autopilot"}:
                module = str(payload.get("module") or "")
                tasks = [
                    task
                    for task in list_tasks(hub)
                    if task.module.strip() == module
                    and task.status.value not in {"done", "archived"}
                ]
                preview.update(
                    {
                        "module": module,
                        "tasks": [
                            {"id": task.id, "title": task.title}
                            for task in tasks[:20]
                        ],
                        "total": len(tasks),
                        "review_mode": payload.get("review_mode") or "agent",
                        "warning": ""
                        if tasks
                        else "В выбранном модуле нет открытых задач.",
                    }
                )
                if kind == "schedule_autopilot":
                    preview["start_at"] = payload.get("start_at") or ""
            elif kind == "update_project_profile":
                from . import project_profile

                profile = project_profile.load_profile(hub)
                labels = {
                    "kind": "Тип проекта",
                    "summary": "Кратко",
                    "stack": "Стек",
                    "validation": "Проверки",
                    "packs": "Паки",
                    "notes": "Заметки",
                }
                changes = []
                for key, label in labels.items():
                    if key not in payload:
                        continue
                    before = profile.get(key) or ""
                    after = payload.get(key) or ""
                    if isinstance(before, dict):
                        before = ", ".join(
                            f"{name}={value}" for name, value in before.items()
                        )
                    if isinstance(before, list):
                        before = ", ".join(str(item) for item in before)
                    if isinstance(after, dict):
                        after = ", ".join(
                            f"{name}={value}" for name, value in after.items()
                        )
                    if isinstance(after, list):
                        after = ", ".join(str(item) for item in after)
                    if str(before) != str(after):
                        changes.append(
                            {
                                "field": label,
                                "before": str(before or "—"),
                                "after": str(after or "—"),
                            }
                        )
                preview["changes"] = changes
            elif kind == "plan_module":
                preview.update(
                    {
                        "module": payload.get("module") or "",
                        "goal": payload.get("goal") or "",
                        "note": "Планировщик создаст задачи только после подтверждения.",
                    }
                )
            elif kind == "create_task":
                preview.update(
                    {
                        "module": payload.get("module") or "",
                        "criteria": len(payload.get("criteria") or []),
                    }
                )
        except (OSError, ValueError, KeyError):
            preview = {"kind": kind, "error": "не удалось построить предпросмотр"}
        action["preview"] = preview
    return actions


def _effort_hint(chat: dict[str, Any]) -> str:
    effort = str(chat.get("effort") or "auto")
    if effort in {"none", "minimal", "low"}:
        return "Отвечай максимально кратко и по делу, без длинных вступлений. "
    if effort == "medium":
        return "Давай сбалансированный ответ: вывод, краткое объяснение и следующий шаг. "
    if effort == "high":
        return (
            "Анализируй глубоко: проверяй допущения, рассматривай альтернативы, "
            "явно указывай риски и неуверенность. "
        )
    if effort in {"xhigh", "max"}:
        return (
            "Работай с максимальной глубиной: проверяй допущения, рассматривай альтернативы, "
            "явно указывай риски, ограничения и неуверенность. "
        )
    return ""


def _external_paths_hint(chat: dict[str, Any]) -> str:
    paths = [
        str(item).strip()
        for item in (chat.get("external_paths") or [])
        if str(item).strip()
    ][:8]
    if not paths:
        return (
            "Можно читать только папку проекта. Не читай другие проекты, AppData, "
            "домашнюю папку и системные каталоги. "
        )
    return (
        "Пользователь явно разрешил чтение этих внешних папок (только чтение): "
        + "; ".join(paths)
        + ". Другие внешние пути читать нельзя. "
    )


def _settings_context(hub: Path, chat: dict[str, Any]) -> str:
    project = load_project(hub)
    providers, default_provider = get_providers_with_default()
    lines = [
        "## Текущие настройки Kova",
        f"Изоляция запусков: {project.isolation.value}",
        f"Параллельных запусков: {project.max_parallel_runs}",
        f"Локальный режим: {'включён' if project.local_only else 'выключен'}",
        f"Сетевой щит: {'включён' if project.egress_guard else 'выключен'}",
        f"Лимит токенов: {project.token_budget} (0 = без лимита)",
        f"Провайдер по умолчанию: {default_provider or 'не выбран'}",
        (
            "Настройка проекта: НЕ ЗАВЕРШЕНА (новый или добавленный извне проект). "
            "Минимум: тип и стек, язык, команды install/test/build, паки, "
            "изоляция запусков, провайдер и модель. Предложи настроить вместе "
            "в чате или вручную и не запускай автопилот до подтверждения."
            if project.setup_needed
            else "Настройка проекта: завершена."
        ),
        "Провайдеры и модели:",
    ]
    installed = [
        item
        for item in providers
        if item.get("installed") and item.get("enabled")
    ]
    for item in installed:
        models = [str(model) for model in (item.get("models") or []) if model]
        default_model = str(item.get("default_model") or item.get("api_model") or "")
        if default_model and default_model not in models:
            models.insert(0, default_model)
        shown = models[:24]
        suffix = f" · ещё {len(models) - len(shown)}" if len(models) > len(shown) else ""
        lines.append(
            f"- {item.get('name')} ({item.get('id')})"
            f"{' (основной)' if item.get('default') else ''} · "
            f"по умолчанию: {default_model or '—'} · "
            f"модели: {', '.join(shown) if shown else 'каталог не загружен'}{suffix}"
        )
    if not installed:
        lines.append("- нет доступных провайдеров")
    lines += [
        f"Провайдер этого чата: {chat.get('provider_id') or 'не выбран'}; "
        f"модель: {chat.get('model') or 'не выбрана'}",
        f"Внешние папки чата: {', '.join(chat.get('external_paths') or []) or 'нет'}",
    ]
    try:
        from .checks.doctor import run_doctor

        warnings = [
            f"{item.name}: {item.message}"
            for item in run_doctor(hub)
            if item.status.value == "warning"
        ]
    except (OSError, ValueError):
        warnings = []
    if warnings:
        lines.append("Предупреждения Doctor: " + "; ".join(warnings[:8]))
    return chr(10).join(lines)


def get_providers_with_default() -> tuple[list[dict[str, Any]], str]:
    try:
        from .agents.providers import list_providers

        rows, default = list_providers()
        return rows, default
    except (OSError, ValueError):
        return [], ""


def _prompt(hub: Path, chat: dict[str, Any]) -> tuple[str, str]:
    system = (
        "Ты — Kova, локальный ассистент проекта. Отвечай на языке последнего сообщения пользователя: "
        "английский запрос — английский ответ, украинский — украинский, испанский — испанский. "
        "Не переключайся на русский только из-за языка этих инструкций. Если сообщение слишком короткое "
        "или язык не определён, используй язык интерфейса: "
        f"{ {'ru': 'русский', 'en': 'английский', 'uk': 'украинский'}.get(get_language(), 'русский') }. "
        "Отвечай по делу, опираясь на контекст ниже. "
        "Оформляй ответы структурно: короткие заголовки, списки и таблицы для сравнений; "
        "важное выделяй **жирным**, предупреждения — цитатой вида `> **Важно:** ...`. "
        "Не перегружай ответ форматированием. "
        "Если данных не хватает — скажи, чего не хватает, и предложи следующий шаг. "
        "Не утверждай, что изменил файлы или создал задачу, если это не сделано. "
        "Используй только факты из контекста. Не выдумывай задачи, ассеты, запуски и цифры; "
        "если данных нет — так и скажи. "
        "Создание задач, запуск агентов и изменения файлов выполняются только через Kova с подтверждением. "
        "В чате у тебя только чтение. Не меняй файлы и не запускай команды. "
        "В чате нет режима Build и нет переключателя Plan/Build: не утверждай, что пользователь может переключить тебя внутри чата. "
        "Изменения задач, критериев, модулей и запуск автопилота оформляй действиями kova-action; Kova покажет предпросмотр и выполнит только после подтверждения. "
        "Критические настройки — изоляция, local_only, egress_guard, лимит токенов, провайдеры, ключи, удаление и откат — не предлагай действиями; объясни и предложи сделать вручную. "
        "Grill Me — встроенный скилл проектного интервью (команда /grill-me). Предлагай его, если проект новый или пустой и запрос широкий: что строим, MVP, стек, архитектура, первые задачи; а также если не хватает брифа. "
        "Не навязывай Grill Me для маленькой конкретной задачи — достаточно 2-3 вопросов текстом. Если пользователь просит «сделай сразу», не блокируй его, работай с разумными допущениями. "
        "Если нужны ответы пользователя, задавай вопросы обычным текстом; интерактивных question-tools в чате нет. "
        "Если в контексте указано, что настройка проекта НЕ ЗАВЕРШЕНА, при первом содержательном запросе сначала коротко сообщи, что это новый или добавленный извне проект, и предложи два пути: настроить вместе в чате или вручную в разделе проекта. Перечисли самое важное: тип и стек, язык, команды install/test/build, паки, изоляцию запусков, провайдера и модель. Не запускай задачи и автопилот, пока пользователь не подтвердит настройку или не скажет, что настроит сам. "
        "Не выдумывай элементы интерфейса и настройки, которых нет в справке; если не уверен — так и скажи. "
        "Для автопилота планировщик и исполнитель могут совпадать, а ревьюер должен отличаться провайдером или моделью. "
        "Kova может приложить прочитанные браузером страницы и research-досье; используй их содержимое и не выдумывай факты, которых там нет. "
        "Если пользователь здоровается, продолжает диалог или задаёт вопрос, не требующий проекта, "
        "отвечай из истории чата и не начинай с отчёта о чтении брифа или проверке папки. "
        "Не пересказывай, что ты прочитал бриф или проверил папку, если это не изменило ответ. "
        "Исследуй проект только когда без этого действительно нельзя ответить. "
        + _external_paths_hint(chat)
        + "Если для ответа нужен другой внешний путь или действие — скажи об этом и предложи отдельную задачу."
        + _actions_hint()
    )
    from .project_context import links_guide, prompt_context

    system += (
        chr(10) * 2
        + "## Справка по Kova"
        + chr(10)
        + "Если вопрос о самом приложении, его меню, настройках, запуске или безопасности — "
        + "отвечай по этой справке, а не по внутренней структуре .hub."
        + chr(10)
        + KOVA_APP_GUIDE
        + chr(10) * 2
        + links_guide()
    )
    nl = chr(10)
    request_text = ""
    for message in reversed(chat.get("messages") or []):
        if message.get("role") == "user":
            request_text = str(message.get("content") or "")
            break
    materials = prompt_context(hub, request_text)
    chat_skills: list[str] = []
    for message in reversed(chat.get("messages") or []):
        if message.get("role") == "user":
            chat_skills = [str(item) for item in (message.get("skills") or [])]
            break
    skill_text = ""
    if chat_skills:
        from . import skills as skill_store

        skill_text = skill_store.skill_prompt(chat_skills, hub)
    from . import architecture, code_graph, decisions, handoff, pack_library, project_profile

    profile_text = project_profile.context_text(hub, max_chars=1600)
    pack_text = pack_library.context_text(hub, max_chars=2400)
    handoff_text = handoff.context_text(hub, max_chars=2600)
    decision_text = decisions.context_text(hub, max_chars=2400)
    graph_text = ""
    architecture_text = ""
    dependency_text = ""
    if (hub.parent / "package.json").is_file():
        from . import dependency_policy

        graph_text = code_graph.context_text(hub.parent, max_chars=2200)
        architecture_text = architecture.context_text(hub, max_chars=1800)
        dependency_text = dependency_policy.context_text(hub.parent, max_chars=1800)
    context = (
        _task_context(hub, chat)
        + nl * 2
        + _settings_context(hub, chat)
        + (nl * 2 + profile_text if profile_text else "")
        + (nl * 2 + pack_text if pack_text else "")
        + (nl * 2 + graph_text if graph_text else "")
        + (nl * 2 + architecture_text if architecture_text else "")
        + (nl * 2 + dependency_text if dependency_text else "")
        + (nl * 2 + handoff_text if handoff_text else "")
        + (nl * 2 + decision_text if decision_text else "")
        + (nl * 2 + materials if materials else "")
        + (nl * 2 + skill_text if skill_text else "")
        + (nl * 2 + _context_refs_text(hub, chat))
    )
    budget = max(4_000, MAX_PROMPT_CHARS - len(context) - len(system) - 400)
    history = _history(chat, budget)
    prompt = (
        "## Контекст проекта" + nl + context + nl + nl
        + "## История чата" + nl + (history or "пусто") + nl + nl
        + "## Текущий запрос" + nl + (request_text or "пусто") + nl
    )
    return system, prompt


def _egress_network(activity: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    rows: dict[str, dict[str, Any]] = {}
    for item in activity or []:
        if str(item.get("tool") or "") != "network":
            continue
        host = str(item.get("host") or item.get("detail") or "").split(":")[0]
        if not host:
            continue
        row = rows.setdefault(
            host,
            {"host": host, "count": 0, "allowed": item.get("status") != "error"},
        )
        row["count"] += 1
        if item.get("status") == "error":
            row["allowed"] = False
    return sorted(rows.values(), key=lambda item: item["host"])


def _build_egress(
    chat: dict[str, Any],
    provider: dict[str, Any] | None,
    activity: list[dict[str, Any]] | None,
) -> dict[str, Any]:
    files: dict[str, int] = {}
    for item in activity or []:
        tool = str(item.get("tool") or "").lower()
        detail = str(item.get("detail") or "").strip()
        if tool not in {"read", "read_file"} or not detail:
            continue
        size = len(str(item.get("output") or "").encode("utf-8"))
        files[detail] = max(files.get(detail, 0), size)
    attachments: list[dict[str, Any]] = []
    request_bytes = 0
    for message in reversed(chat.get("messages") or []):
        if message.get("role") != "user":
            continue
        request_bytes = len(str(message.get("content") or "").encode("utf-8"))
        attachments = list(message.get("attachments") or [])
        break
    data = {
        "provider_id": str((provider or {}).get("id") or ""),
        "provider_name": str((provider or {}).get("name") or "AI"),
        "remote": _provider_is_remote(provider) if provider else True,
        "files": [
            {"path": path, "bytes": size}
            for path, size in list(files.items())[:40]
        ],
        "file_bytes": sum(files.values()),
        "attachments": len(attachments),
        "attachment_bytes": sum(int(item.get("size") or 0) for item in attachments),
        "request_bytes": request_bytes,
        "network": _egress_network(activity),
    }
    return data


def _finish(
    hub: Path,
    chat_id: str,
    output: str,
    error: str = "",
    activity: list[dict[str, Any]] | None = None,
    usage: dict[str, Any] | None = None,
) -> None:
    with LOCK:
        chat = get_chat(hub, chat_id)
        if chat is None:
            return
        provider = get_provider(str(chat.get("provider_id") or ""))
        egress = _build_egress(chat, provider, activity)
        duration_ms = 0
        started_at = str(chat.get("run_started_at") or "")
        if started_at:
            try:
                started = datetime.fromisoformat(started_at)
                if started.tzinfo is None:
                    started = started.replace(tzinfo=timezone.utc)
                duration_ms = max(
                    0,
                    int((datetime.now(started.tzinfo) - started).total_seconds() * 1000),
                )
            except ValueError:
                duration_ms = 0
        if output.strip():
            clean, actions = _parse_actions(output.strip())
            actions = _enrich_actions(hub, actions)
            _append(
                chat,
                "assistant",
                clean or "Подготовил действие — подтверди его в сообщении.",
                raw_content=output.strip(),
                actions=actions,
                activity=activity or [],
                egress=egress,
                usage=usage or {},
                duration_ms=duration_ms,
            )
        elif error:
            _append(
                chat,
                "assistant",
                f"Ошибка: {error}",
                activity=activity or [],
                egress=egress,
                duration_ms=duration_ms,
            )
        else:
            _append(
                chat,
                "assistant",
                "CLI завершился без текстового ответа.",
                activity=activity or [],
                egress=egress,
                duration_ms=duration_ms,
            )
        tokens = token_total(usage)
        if tokens is not None:
            chat["used_tokens"] = int(chat.get("used_tokens") or 0) + tokens
            chat["last_usage"] = usage
        chat["status"] = "failed" if error else "idle"
        chat["error"] = error
        chat["streaming_output"] = ""
        chat["activity"] = []
        chat["run_started_at"] = ""
        chat["updated_at"] = _now()
        _save(hub, chat)


def _network_activity(guard: EgressGuard) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for index, event in enumerate(guard.summary()):
        host = str(event.get("host") or "")
        port = int(event.get("port") or 443)
        allowed = bool(event.get("allowed"))
        rows.append(
            {
                "id": f"net-{index}",
                "kind": "network",
                "label": "Сеть: " + host,
                "detail": f"{host}:{port}",
                "host": host,
                "status": "done" if allowed else "error",
                "duration_ms": 0,
                "output": "" if allowed else "заблокировано egress allowlist",
                "tool": "network",
                **({"flags": ["network"]} if not allowed else {}),
            }
        )
    return rows


def _run_cli(
    hub: Path,
    chat_id: str,
    provider: dict[str, Any],
    prompt: str,
    model: str,
    effort: str = "auto",
) -> None:
    timeout = int(provider.get("timeout") or 1800)
    chunks: list[str] = []
    guard: EgressGuard | None = None
    jail = ProcessJail()
    try:
        use_stdin = bool(provider.get("prompt_via_stdin"))
        chat_args = list(provider.get("chat_args") or [])
        if not chat_args:
            chat_args = list(provider.get("read_only_args") or [])
        if not chat_args:
            raise RuntimeError(
                "для этого CLI не настроен безопасный режим чата: задай аргументы "
                "«только чтение» в настройках провайдера"
            )
        chat_state = get_chat(hub, chat_id) or {}
        external_paths = [
            str(item)
            for item in chat_state.get("external_paths") or []
            if str(item).strip()
        ]
        chat_args = harden_chat_args(provider, chat_args, external_paths)
        try:
            project = load_project(hub)
        except (OSError, ValueError):
            project = None
        if project is not None and project.egress_guard:
            hosts = egress_hosts(provider)
            if hosts:
                guard = EgressGuard(hosts)
        if effort and effort != "auto":
            if provider.get("id") == "claude" and effort in {
                "low",
                "medium",
                "high",
                "xhigh",
                "max",
            }:
                chat_args += ["--effort", effort]
            elif provider.get("id") == "codex" and effort in {
                "low",
                "medium",
                "high",
                "xhigh",
            }:
                chat_args += ["-c", f'model_reasoning_effort="{effort}"']
        chat_provider = {**provider, "args": chat_args}
        model_for_cli = apply_effort(provider, model, effort)
        argv = build_command(
            chat_provider,
            prompt,
            model_for_cli,
            prompt_via_stdin=use_stdin,
        )
        process = subprocess.Popen(
            argv,
            cwd=str(hub.parent),
            stdin=subprocess.PIPE if use_stdin else subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=apply_guard_env(
                prepare_chat_env(
                    provider,
                    provider_env(),
                    str(hub.parent),
                    external_paths,
                ),
                guard,
            ) if guard else prepare_chat_env(
                provider,
                provider_env(),
                str(hub.parent),
                external_paths,
            ),
            **spawn_kwargs(),
        )
        if use_stdin and process.stdin is not None:
            process.stdin.write(prompt)
            process.stdin.close()
        if jail.available:
            jail.assign(process.pid)
        with LOCK:
            PROCESSES[chat_id] = process

        def drain() -> None:
            stream = process.stdout
            if stream is None:
                return
            for line in stream:
                with LOCK:
                    chunks.append(line)
                    chat = get_chat(hub, chat_id)
                    if chat is not None:
                        raw_output = "".join(chunks)
                        chat["activity"] = extract_activity(
                            raw_output, provider, project_root=str(hub.parent)
                        )
                        chat["streaming_output"] = stream_display(
                            raw_output, provider
                        )[-80_000:]
                        chat["updated_at"] = _now()
                        _save(hub, chat)

        reader = threading.Thread(target=drain, daemon=True)
        reader.start()
        process.wait(timeout=timeout)
        reader.join(timeout=3)
        output = "".join(chunks)
        parsed = parse_output(output, provider)
        display = parsed.get("display") or output
        activity = extract_activity(
            output, provider, final=True, project_root=str(hub.parent)
        )
        if guard is not None:
            activity.extend(_network_activity(guard))
            guard.stop()
            guard = None
        error = "" if process.returncode == 0 else f"CLI завершился с кодом {process.returncode}"
        _finish(hub, chat_id, display, error, activity, parsed.get("usage"))
    except subprocess.TimeoutExpired:
        _kill(chat_id)
        _finish(hub, chat_id, "".join(chunks), f"превышен лимит {timeout} секунд")
    except (OSError, ValueError) as exc:
        _finish(hub, chat_id, "".join(chunks), str(exc))
    finally:
        if guard is not None:
            guard.stop()
        jail.close()
        with LOCK:
            PROCESSES.pop(chat_id, None)


def _run_api(
    hub: Path,
    chat_id: str,
    provider: dict[str, Any],
    prompt: str,
    model: str,
    system: str,
    media: list[dict[str, Any]] | None = None,
) -> None:
    key = get_secret(str(provider["id"]))
    if not key and not str(provider.get("local_api")):
        _finish(hub, chat_id, "", "API-ключ не сохранён")
        return

    def on_text(text: str) -> None:
        with LOCK:
            chat = get_chat(hub, chat_id)
            if chat is None:
                return
            chat["streaming_output"] = text[-80_000:]
            chat["updated_at"] = _now()
            _save(hub, chat)

    try:
        effective = dict(provider)
        if str(model or "").strip():
            effective["api_model"] = str(model).strip()
        output, usage = run_api_chat(
            effective,
            prompt,
            key,
            on_text=on_text,
            system=system,
            media=media or [],
        )
        _finish(hub, chat_id, output, usage=usage)
    except Exception as exc:
        _finish(hub, chat_id, "", str(exc)[:1000])


def send_message(
    hub: Path,
    chat_id: str,
    text: str,
    attachments: list[dict[str, Any]] | None = None,
    skills: list[str] | None = None,
    context_refs: list[dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    attachments = [*(attachments or []), *_browser_attachments(text)]
    with LOCK:
        chat = get_chat(hub, chat_id)
        if chat is None:
            return None
        if chat.get("status") == "running":
            raise RuntimeError("чат уже отвечает")
        provider = get_provider(str(chat.get("provider_id") or ""))
        if provider is not None and not str(chat.get("provider_id") or "").strip():
            chat["provider_id"] = str(provider.get("id") or "")
        saved = save_attachments(hub, chat_id, attachments or [])
        content = text.strip()
        if RESEARCH_RE.match(content):
            content = _research_prompt(text)
        if not content and saved:
            content = "Посмотри вложения: " + ", ".join(
                str(item.get("name") or "файл") for item in saved
            )
        if provider is not None:
            project = load_project(hub)
            if project.local_only and _provider_is_remote(provider):
                _append(chat, "user", content, attachments=saved)
                _append(
                    chat,
                    "assistant",
                    "Включён режим «только локальные модели». Этот провайдер отправляет "
                    "данные в интернет, поэтому запрос не отправлен. Переключись на локальный "
                    "API или выключи режим в Агентах.",
                )
                chat["status"] = "idle"
                chat["error"] = "local-only"
                chat["updated_at"] = _now()
                _save(hub, chat)
                return chat
            if _provider_is_remote(provider) and str(provider.get("id") or "") not in project.remote_consents:
                _append(chat, "user", content, attachments=saved)
                _append(
                    chat,
                    "assistant",
                    "Нужно подтвердить отправку данных провайдеру «"
                    + str(provider.get("name") or provider.get("id") or "AI")
                    + "». Это внешний провайдер: текст запроса и файлы, которые "
                    "прочитает агент, будут отправлены ему. Подтверди отправку в интерфейсе чата.",
                )
                chat["status"] = "idle"
                chat["error"] = "consent-required"
                chat["updated_at"] = _now()
                _save(hub, chat)
                return chat
        _append(
            chat,
            "user",
            content,
            attachments=saved,
            skills=list(dict.fromkeys(skills or [])),
            context_refs=list(context_refs or [])[:20],
        )
        chat["status"] = "running"
        chat["run_started_at"] = _now()
        chat["activity"] = []
        chat["error"] = ""
        chat["streaming_output"] = ""
        if chat.get("title") in {"", "Новый чат"}:
            title_source = content or (saved[0].get("name") if saved else "")
            chat["title"] = str(title_source).strip().splitlines()[0][:80] or "Новый чат"
        _save(hub, chat)
        model = str(chat.get("model") or "")
        system, prompt = _prompt(hub, chat)
        media = _message_media(hub, chat)

    if provider is None:
        _finish(hub, chat_id, "", "AI-провайдер не найден")
        return get_chat(hub, chat_id)
    if not provider.get("installed"):
        _finish(hub, chat_id, "", "CLI или API-провайдер не настроен")
        return get_chat(hub, chat_id)

    if not model:
        model = str(provider.get("default_model") or "")
        if not model and provider.get("models"):
            model = str(provider["models"][0])
        if model:
            with LOCK:
                current = get_chat(hub, chat_id)
                if current is not None and not current.get("model"):
                    current["model"] = model
                    _save(hub, current)
    if not model and (
        provider.get("kind") == "api"
        or any(
            "{model}" in str(arg)
            for arg in (provider.get("chat_args") or provider.get("args") or [])
        )
    ):
        _finish(hub, chat_id, "", "Выбери модель для чата")
        return get_chat(hub, chat_id)

    if provider.get("kind") == "api":
        target = _run_api
        args = (hub, chat_id, provider, prompt, model, system, media)
    else:
        target = _run_cli
        args = (
            hub,
            chat_id,
            provider,
            system + chr(10) * 2 + prompt,
            model,
            str(chat.get("effort") or "auto"),
        )
    thread = threading.Thread(target=target, args=args, daemon=True)
    thread.start()
    return get_chat(hub, chat_id)


def _provider_is_remote(provider: dict[str, Any]) -> bool:
    if str(provider.get("kind") or "cli") == "api":
        return not bool(provider.get("local_api"))
    return True


def _kill(chat_id: str) -> None:
    with LOCK:
        process = PROCESSES.get(chat_id)
    if process is not None:
        kill_process_group(process)


def cancel_chat(hub: Path, chat_id: str) -> dict[str, Any] | None:
    chat = get_chat(hub, chat_id)
    if chat is None:
        return None
    _kill(chat_id)
    _finish(hub, chat_id, "", "ответ остановлен")
    return get_chat(hub, chat_id)


def _execute_action(hub: Path, action: dict[str, Any]) -> dict[str, Any]:
    from .domain.enums import Engine, TaskStatus, TaskType
    from .domain.ledger import LedgerEvent
    from .domain.task import Criterion, Task
    from .storage.ledger import append_event
    from .storage.projects import load_project, save_project
    from .storage.tasks import get_task, list_tasks, save_task

    kind = str(action.get("type") or "")
    payload = action.get("payload") or {}

    if kind == "create_task":
        project = load_project(hub)
        title = str(payload.get("title") or "Задача из чата")[:200]
        goal = str(payload.get("goal") or "")
        raw_type = str(payload.get("type") or "").strip().lower()
        type_aliases = {
            "документ": "document",
            "документация": "document",
            "док": "document",
            "doc": "document",
            "docs": "document",
            "text": "document",
            "gdd": "document",
            "дизайн": "design",
            "модель": "model",
            "анимация": "animation",
            "эффект": "effect",
            "текстура": "texture",
            "код": "code",
            "уровень": "level",
            "экспорт": "export",
        }
        if not raw_type:
            haystack = f"{title} {goal}".lower()
            if any(word in haystack for word in ("gdd", "документ", "документац", "markdown", ".md")):
                raw_type = "document"
            elif any(word in haystack for word in ("дизайн", "концепц", "game design", "механик")):
                raw_type = "design"
            elif any(word in haystack for word in ("анимац", "animation", "риг", "rig")):
                raw_type = "animation"
            elif any(word in haystack for word in ("текстур", "texture", "uv", "материал")):
                raw_type = "texture"
            elif any(word in haystack for word in ("модел", "model", "меш", "mesh", "скульпт")):
                raw_type = "model"
            elif any(word in haystack for word in ("эффект", "effect", "vfx", "частиц")):
                raw_type = "effect"
            elif any(word in haystack for word in ("уровень", "level", "локац")):
                raw_type = "level"
            elif any(word in haystack for word in ("экспорт", "export", "fbx", "gltf")):
                raw_type = "export"
            else:
                raw_type = "code"
        try:
            task_type = TaskType(type_aliases.get(raw_type, raw_type))
        except ValueError:
            task_type = TaskType.code
        haystack = f"{title} {goal}".lower()
        if task_type in {TaskType.design, TaskType.code} and any(
            word in haystack for word in ("gdd", "документ", "документац", "markdown", ".md")
        ):
            task_type = TaskType.document
        task_engine = (
            Engine.generic
            if task_type in {TaskType.design, TaskType.document}
            else project.engine
        )
        task = Task(
            title=title,
            type=task_type,
            engine=task_engine,
            module=str(payload.get("module") or "")[:80],
            goal=goal,
            criteria=[
                Criterion(text=str(item))
                for item in (payload.get("criteria") or [])
                if str(item).strip()
            ][:20],
        )
        saved = save_task(hub, task)
        append_event(
            hub,
            LedgerEvent(
                type="task.created",
                subject=saved.id,
                actor="Kova Chat",
                data={"title": saved.title},
            ),
        )
        return {"task_id": saved.id, "title": saved.title, "status": saved.status.value}

    if kind == "update_task":
        task = get_task(hub, str(payload.get("task_id") or ""))
        if task is None:
            raise RuntimeError("задача не найдена")
        previous = task.status
        undo = {
            "title": task.title,
            "goal": task.goal,
            "next_step": task.next_step,
            "module": task.module,
            "status": task.status.value,
            "criteria": [
                {"text": item.text, "done": item.done} for item in task.criteria
            ],
            "depends_on": list(task.depends_on),
        }
        if payload.get("title"):
            task.title = str(payload["title"])[:200]
        if payload.get("goal"):
            task.goal = str(payload["goal"])
        if payload.get("next_step"):
            task.next_step = str(payload["next_step"])
        if payload.get("status"):
            status = str(payload["status"])
            if status not in {"draft", "ready"}:
                raise RuntimeError("чат может менять статус только на draft или ready")
            task.status = TaskStatus(status)
        if "module" in payload:
            task.module = str(payload.get("module") or "").strip()[:120]
        if isinstance(payload.get("criteria"), list):
            existing = {item.text: item for item in task.criteria}
            task.criteria = [
                Criterion(
                    text=str(text).strip()[:300],
                    done=existing[text].done if text in existing else False,
                )
                for text in (
                    str(item).strip()[:300] for item in payload["criteria"]
                )
                if text
            ][:20]
        if isinstance(payload.get("depends_on"), list):
            tasks = {item.id: item for item in list_tasks(hub)}
            dependencies = list(
                dict.fromkeys(
                    str(item).strip()
                    for item in payload["depends_on"]
                    if str(item).strip()
                )
            )
            if task.id in dependencies:
                raise RuntimeError("задача не может зависеть от себя")
            for dependency in dependencies:
                if dependency not in tasks:
                    raise RuntimeError(f"зависимость не найдена: {dependency}")
            graph = {
                item.id: [
                    dependency
                    for dependency in item.depends_on
                    if dependency in tasks
                ]
                for item in tasks.values()
            }
            graph[task.id] = dependencies

            def has_cycle(node: str, trail: set[str]) -> bool:
                if node in trail:
                    return True
                return any(
                    has_cycle(dependency, trail | {node})
                    for dependency in graph.get(node, [])
                )

            if has_cycle(task.id, set()):
                raise RuntimeError("зависимости задачи образуют цикл")
            task.depends_on = dependencies
        saved = save_task(hub, task)
        if saved.status is not previous:
            append_event(
                hub,
                LedgerEvent(
                    type="task.status",
                    subject=saved.id,
                    actor="Kova Chat",
                    data={"from": previous.value, "to": saved.status.value},
                ),
            )
        append_event(
            hub,
            LedgerEvent(
                type="task.updated",
                subject=saved.id,
                actor="Kova Chat",
                data={
                    "fields": sorted(
                        key
                        for key in (
                            "title",
                            "goal",
                            "next_step",
                            "module",
                            "criteria",
                            "depends_on",
                            "status",
                        )
                        if key in payload
                    )
                },
            ),
        )
        return {
            "task_id": saved.id,
            "title": saved.title,
            "status": saved.status.value,
            "previous_status": previous.value,
            "criteria": len(saved.criteria),
            "module": saved.module,
            "undo_available": True,
            "previous": undo,
            "applied_updated_at": saved.updated_at.isoformat(),
        }

    if kind == "update_project_settings":
        project = load_project(hub)
        critical = {
            key
            for key in ("isolation", "token_budget", "local_only", "egress_guard")
            if key in payload
        }
        if critical:
            raise RuntimeError(
                "критические настройки проекта меняются только вручную"
            )
        previous_settings = {
            "isolation": project.isolation.value,
            "max_parallel_runs": project.max_parallel_runs,
            "token_budget": project.token_budget,
            "local_only": project.local_only,
            "egress_guard": project.egress_guard,
        }
        changed: dict[str, Any] = {}
        if payload.get("max_parallel_runs") is not None:
            project.max_parallel_runs = max(
                1, min(4, int(payload["max_parallel_runs"]))
            )
            changed["max_parallel_runs"] = project.max_parallel_runs
        if not changed:
            raise RuntimeError("нет допустимых настроек")
        save_project(hub, project)
        append_event(
            hub,
            LedgerEvent(
                type="project.settings.updated",
                subject="project",
                actor="Kova Chat",
                data=changed,
            ),
        )
        return {
            "settings": changed,
            "undo_available": True,
            "previous": previous_settings,
            "applied_updated_at": project.updated_at.isoformat(),
        }

    if kind == "start_agent_run":
        from .agents import runner

        record = runner.start_run(
            hub,
            str(payload.get("task_id") or ""),
            provider_id=str(payload.get("provider_id") or "") or None,
            message=str(payload.get("message") or ""),
            model=str(payload.get("model") or "") or None,
        )
        return {
            "task_id": record.get("task_id"),
            "run_id": record.get("id"),
            "status": record.get("status"),
        }

    if kind == "update_project_profile":
        from . import project_profile
        from .storage.projects import load_project

        profile = project_profile.load_profile(hub)
        merged = {**profile, **payload}
        saved = project_profile.save_profile(hub, merged)
        project = load_project(hub)
        return {
            "profile": saved,
            "setup_needed": project.setup_needed,
            "undo_available": False,
        }

    if kind == "plan_module":
        from .agents import autopilot
        from .domain.autopilot import AutopilotConfig
        from .storage.autopilot import load_autopilot, save_autopilot

        module = str(payload.get("module") or "").strip()[:120]
        goal = str(payload.get("goal") or "").strip()
        planner = str(payload.get("planner_provider") or "").strip()
        planner_model = str(payload.get("planner_model") or "").strip()
        implementer = str(payload.get("implementer_provider") or "").strip()
        implementer_model = str(payload.get("implementer_model") or "").strip()
        reviewer = str(payload.get("reviewer_provider") or "").strip()
        reviewer_model = str(payload.get("reviewer_model") or "").strip()
        start_at = str(payload.get("start_at") or "").strip()
        if not module or not goal or not planner:
            raise RuntimeError("нужны module, goal и planner_provider")
        if start_at and not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", start_at):
            raise RuntimeError("start_at должен быть в формате HH:MM")
        try:
            rounds = max(1, min(3, int(payload.get("max_rounds") or 2)))
        except (TypeError, ValueError):
            rounds = 2
        config: AutopilotConfig | None = None
        if implementer and reviewer:
            config = AutopilotConfig(
                enabled=bool(start_at),
                start_at=start_at or "09:00",
                module=module,
                implementer_provider=implementer,
                implementer_model=implementer_model,
                reviewer_provider=reviewer,
                reviewer_model=reviewer_model,
                planner_provider=planner,
                planner_model=planner_model,
                max_rounds=rounds,
            )
            if not autopilot.reviewer_is_independent(config):
                raise RuntimeError(
                    "ревьюер должен отличаться от исполнителя провайдером или моделью"
                )
        will_start = bool(config and not start_at)
        if will_start and autopilot.autopilot_running():
            raise RuntimeError("автопилот уже запущен")
        tasks = autopilot.generate_plan(
            hub, module, goal, planner, model=planner_model
        )
        result: dict[str, Any] = {
            "module": module,
            "tasks": len(tasks),
            "task_id": tasks[0].id if tasks else "",
            "status": "planned",
        }
        if config is not None:
            state = load_autopilot(hub)
            state.config = config
            save_autopilot(hub, state)
            if start_at:
                append_event(
                    hub,
                    LedgerEvent(
                        type="autopilot.scheduled",
                        subject=module,
                        actor="Kova Chat",
                        data={
                            "module": module,
                            "start_at": start_at,
                            "max_rounds": rounds,
                        },
                    ),
                )
                result["status"] = "scheduled"
                result["start_at"] = start_at
            else:
                autopilot.begin_run(hub, config)
                state = load_autopilot(hub)
                result["status"] = state.run.status if state.run else ""
                result["run_id"] = state.run.id if state.run else ""
        return result

    if kind in {"start_autopilot", "schedule_autopilot"}:
        from .agents import autopilot
        from .domain.autopilot import AutopilotConfig
        from .storage.autopilot import load_autopilot, save_autopilot

        module = str(payload.get("module") or "").strip()
        implementer = str(payload.get("implementer_provider") or "").strip()
        reviewer = str(payload.get("reviewer_provider") or "").strip()
        try:
            rounds = max(1, min(3, int(payload.get("max_rounds") or 2)))
        except (TypeError, ValueError):
            rounds = 2
        if not module or not implementer or not reviewer:
            raise RuntimeError("нужны module, implementer_provider и reviewer_provider")
        config = AutopilotConfig(
            enabled=kind == "schedule_autopilot",
            start_at=str(payload.get("start_at") or "09:00"),
            module=module,
            implementer_provider=implementer,
            implementer_model=str(payload.get("implementer_model") or "").strip(),
            reviewer_provider=reviewer,
            reviewer_model=str(payload.get("reviewer_model") or "").strip(),
            max_rounds=rounds,
        )
        if not autopilot.reviewer_is_independent(config):
            raise RuntimeError(
                "ревьюер должен отличаться от исполнителя провайдером или моделью"
            )
        if kind == "schedule_autopilot":
            state = load_autopilot(hub)
            state.config = config
            save_autopilot(hub, state)
            append_event(
                hub,
                LedgerEvent(
                    type="autopilot.scheduled",
                    subject=module,
                    actor="Kova Chat",
                    data={
                        "module": module,
                        "start_at": config.start_at,
                        "max_rounds": rounds,
                    },
                ),
            )
            return {
                "module": module,
                "start_at": config.start_at,
                "max_rounds": rounds,
                "status": "scheduled",
            }
        if autopilot.autopilot_running():
            raise RuntimeError("автопилот уже запущен")
        autopilot.begin_run(hub, config)
        state = load_autopilot(hub)
        return {
            "module": module,
            "run_id": state.run.id if state.run else "",
            "status": state.run.status if state.run else "",
            "max_rounds": rounds,
        }

    raise RuntimeError("неизвестное действие")


def undo_action(hub: Path, chat_id: str, action_id: str) -> dict[str, Any] | None:
    with LOCK:
        chat = get_chat(hub, chat_id)
        if chat is None:
            return None
        target: dict[str, Any] | None = None
        for message in chat.get("messages") or []:
            for action in message.get("actions") or []:
                if action.get("id") == action_id:
                    target = action
                    break
            if target is not None:
                break
        if target is None:
            raise KeyError("action not found")
        if target.get("status") != "approved":
            raise RuntimeError("отменить можно только выполненное действие")
        result = target.get("result") or {}
        if not result.get("undo_available"):
            raise RuntimeError("для этого действия отмена недоступна")
        previous = result.get("previous")
        if not isinstance(previous, dict):
            raise RuntimeError("нет данных для отмены")
        kind = str(target.get("type") or "")

    try:
        from .domain.ledger import LedgerEvent
        from .storage.ledger import append_event

        if kind == "update_task":
            from .domain.enums import TaskStatus
            from .domain.task import Criterion
            from .storage.tasks import get_task, save_task

            task = get_task(hub, str(previous.get("task_id") or ""))
            if task is None:
                task = get_task(hub, str((target.get("payload") or {}).get("task_id") or ""))
            if task is None:
                raise RuntimeError("задача не найдена")
            applied_at = str(result.get("applied_updated_at") or "")
            if applied_at and task.updated_at.isoformat() != applied_at:
                raise RuntimeError("задача уже изменилась после действия")
            task.title = str(previous.get("title") or task.title)
            task.goal = str(previous.get("goal") or "")
            task.next_step = str(previous.get("next_step") or "")
            task.module = str(previous.get("module") or "")
            task.status = TaskStatus(str(previous.get("status") or task.status.value))
            task.criteria = [
                Criterion(text=str(item.get("text") or ""), done=bool(item.get("done")))
                for item in (previous.get("criteria") or [])
                if str(item.get("text") or "").strip()
            ]
            task.depends_on = [
                str(item) for item in (previous.get("depends_on") or []) if str(item)
            ]
            save_task(hub, task)
            append_event(
                hub,
                LedgerEvent(
                    type="task.updated",
                    subject=task.id,
                    actor="Kova Chat undo",
                    data={"undo": True},
                ),
            )
        elif kind == "update_project_settings":
            from .domain.enums import IsolationMode
            from .storage.projects import load_project, save_project

            project = load_project(hub)
            applied_at = str(result.get("applied_updated_at") or "")
            if applied_at and project.updated_at.isoformat() != applied_at:
                raise RuntimeError("настройки уже изменились после действия")
            project.isolation = IsolationMode(
                str(previous.get("isolation") or project.isolation.value)
            )
            project.max_parallel_runs = int(
                previous.get("max_parallel_runs") or project.max_parallel_runs
            )
            project.token_budget = int(
                previous.get("token_budget") or project.token_budget
            )
            project.local_only = bool(previous.get("local_only"))
            project.egress_guard = bool(previous.get("egress_guard"))
            save_project(hub, project)
            append_event(
                hub,
                LedgerEvent(
                    type="project.settings.updated",
                    subject="project",
                    actor="Kova Chat undo",
                    data={"undo": True},
                ),
            )
        else:
            raise RuntimeError("для этого типа действия отмена недоступна")
    except Exception as exc:  # noqa: BLE001 - surfaced to the user
        with LOCK:
            chat = get_chat(hub, chat_id)
            if chat is not None:
                for message in chat.get("messages") or []:
                    for action in message.get("actions") or []:
                        if action.get("id") == action_id:
                            action["error"] = str(exc)[:1000]
                chat["updated_at"] = _now()
                _save(hub, chat)
        raise

    with LOCK:
        chat = get_chat(hub, chat_id)
        if chat is None:
            return None
        for message in chat.get("messages") or []:
            for action in message.get("actions") or []:
                if action.get("id") == action_id:
                    action["status"] = "undone"
                    action["result"] = {**(action.get("result") or {}), "undo_available": False}
                    action["error"] = ""
        chat["updated_at"] = _now()
        _save(hub, chat)
        return chat


def decide_action(
    hub: Path,
    chat_id: str,
    action_id: str,
    decision: str,
    payload: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    with LOCK:
        chat = get_chat(hub, chat_id)
        if chat is None:
            return None
        target: dict[str, Any] | None = None
        for message in chat.get("messages") or []:
            for action in message.get("actions") or []:
                if action.get("id") == action_id:
                    target = action
                    break
            if target is not None:
                break
        if target is None:
            raise KeyError("action not found")
        if target.get("status") not in {"pending", "failed"}:
            raise RuntimeError("действие уже обработано")
        if decision == "reject":
            target["status"] = "rejected"
            target["error"] = ""
            chat["updated_at"] = _now()
            _save(hub, chat)
            return chat
        if isinstance(payload, dict) and isinstance(target.get("payload"), dict):
            allowed = {
                "create_task": {"title", "goal", "criteria", "type", "module"},
                "update_task": {
                    "task_id",
                    "title",
                    "status",
                    "next_step",
                    "goal",
                    "module",
                    "criteria",
                    "depends_on",
                },
                "start_autopilot": {
                    "module",
                    "implementer_provider",
                    "implementer_model",
                    "reviewer_provider",
                    "reviewer_model",
                    "max_rounds",
                },
                "schedule_autopilot": {
                    "module",
                    "implementer_provider",
                    "implementer_model",
                    "reviewer_provider",
                    "reviewer_model",
                    "max_rounds",
                    "start_at",
                },
                "plan_module": {
                    "module",
                    "goal",
                    "planner_provider",
                    "planner_model",
                    "implementer_provider",
                    "implementer_model",
                    "reviewer_provider",
                    "reviewer_model",
                    "max_rounds",
                    "start_at",
                },
                "update_project_profile": {
                    "kind",
                    "summary",
                    "stack",
                    "validation",
                    "packs",
                    "notes",
                },
            }.get(str(target.get("type") or ""), set())
            for key in allowed:
                if key in payload:
                    target["payload"][key] = payload[key]
        target["status"] = "approved"
        target["result"] = {}
        target["error"] = ""
        chat["updated_at"] = _now()
        _save(hub, chat)

    try:
        result = _execute_action(hub, target)
        status = "approved"
        error = ""
    except Exception as exc:  # noqa: BLE001 - surfaced to the user
        result = {}
        status = "failed"
        error = str(exc)[:1000]

    with LOCK:
        chat = get_chat(hub, chat_id)
        if chat is None:
            return None
        for message in chat.get("messages") or []:
            for action in message.get("actions") or []:
                if action.get("id") == action_id:
                    action["status"] = status
                    action["result"] = result
                    action["error"] = error
        chat["updated_at"] = _now()
        _save(hub, chat)
        return chat
