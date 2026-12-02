"""Append-only project decision log.

One human-readable file is enough for the first version:

    .hub/decisions.md

The log is injected into agent prompts so a new session knows which stack,
architecture and risky choices were already agreed. It intentionally replaces a
separate Decision Mode and an ADR directory for now.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

FILE_NAME = "decisions.md"
MAX_TEXT = 120_000
MAX_PROMPT_CHARS = 3_500


def _path(hub: Path) -> Path:
    return hub / FILE_NAME


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="minutes")


def _clean(value: str, limit: int = 4000) -> str:
    text = re.sub(r"\s+", " ", str(value or "")).strip()
    return text[:limit]


def append_decision(
    hub: Path,
    title: str,
    context: str = "",
    decision: str = "",
    consequences: str = "",
    task_id: str = "",
) -> dict[str, Any]:
    name = _clean(title, 160)
    if not name:
        raise ValueError("decision title is required")
    path = _path(hub)
    path.parent.mkdir(parents=True, exist_ok=True)
    stamp = _now()
    lines = [f"## {stamp} — {name}"]
    if task_id:
        lines.append(f"- Task: {_clean(task_id, 120)}")
    if context:
        lines.append(f"- Context: {_clean(context)}")
    if decision:
        lines.append(f"- Decision: {_clean(decision)}")
    if consequences:
        lines.append(f"- Consequences: {_clean(consequences)}")
    block = "\n".join(lines) + "\n"
    existing = ""
    if path.is_file():
        try:
            existing = path.read_text(encoding="utf-8")
        except OSError:
            existing = ""
    if not existing:
        existing = "# Project decisions\n\n"
    elif not existing.endswith("\n\n"):
        existing = existing.rstrip("\n") + "\n\n"
    path.write_text(existing + block + "\n", encoding="utf-8")
    return {
        "date": stamp,
        "title": name,
        "context": context,
        "decision": decision,
        "consequences": consequences,
        "task_id": task_id,
        "path": str(path),
    }


def list_decisions(hub: Path, limit: int = 50) -> list[dict[str, Any]]:
    path = _path(hub)
    if not path.is_file():
        return []
    try:
        text = path.read_text(encoding="utf-8", errors="replace")[:MAX_TEXT]
    except OSError:
        return []
    rows: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for line in text.splitlines():
        match = re.match(r"^##\s+(.+?)\s+—\s+(.+?)\s*$", line)
        if match:
            if current is not None:
                rows.append(current)
            current = {
                "date": match.group(1).strip(),
                "title": match.group(2).strip(),
                "body": [],
            }
            continue
        if current is not None:
            current["body"].append(line)
    if current is not None:
        rows.append(current)
    result: list[dict[str, Any]] = []
    for row in rows:
        body = "\n".join(str(item) for item in row.pop("body")).strip()
        result.append({**row, "body": body, "text": f"{row['date']} — {row['title']}\n{body}".strip()})
    result.reverse()
    return result[: max(1, min(500, limit))]


def context_text(hub: Path, max_chars: int = MAX_PROMPT_CHARS) -> str:
    rows = list_decisions(hub, limit=8)
    if not rows:
        return ""
    lines = ["## Журнал решений проекта"]
    for row in rows:
        block = f"### {row['date']} — {row['title']}\n{row['body']}".strip()
        if len("\n\n".join(lines)) + len(block) > max_chars:
            break
        lines.append(block)
    if len(lines) == 1:
        return ""
    return "\n\n".join(lines)


def decisions_text(hub: Path) -> str:
    path = _path(hub)
    if not path.is_file():
        return ""
    try:
        return path.read_text(encoding="utf-8", errors="replace")[:MAX_TEXT]
    except OSError:
        return ""
