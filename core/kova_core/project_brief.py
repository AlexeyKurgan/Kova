"""Project brief and feature map.

The brief is the human-readable answer to "what are we building and why".
The feature map turns it into a small, reviewable plan. Both live inside the
project under `.hub/` so they travel with the repository.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

FILE_NAME = "project-brief.json"
BRIEF_VERSION = 1
PRIORITIES = {"mvp", "later", "never"}


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _text(value: Any, limit: int = 4000) -> str:
    return str(value or "").strip()[:limit]


def _lines(value: Any, limit: int = 40) -> list[str]:
    if not isinstance(value, list):
        return []
    rows: list[str] = []
    for item in value:
        text = _text(item, 500)
        if text and text not in rows:
            rows.append(text)
    return rows[:limit]


def _features(value: Any) -> list[dict[str, str]]:
    if not isinstance(value, list):
        return []
    rows: list[dict[str, str]] = []
    for item in value[:100]:
        if not isinstance(item, dict):
            continue
        title = _text(item.get("title"), 200)
        if not title:
            continue
        priority = str(item.get("priority") or "mvp").strip().lower()
        rows.append(
            {
                "title": title,
                "description": _text(item.get("description"), 1000),
                "priority": priority if priority in PRIORITIES else "mvp",
            }
        )
    return rows


def normalize(payload: dict[str, Any] | None) -> dict[str, Any]:
    data = payload if isinstance(payload, dict) else {}
    return {
        "version": BRIEF_VERSION,
        "vision": _text(data.get("vision")),
        "audience": _text(data.get("audience")),
        "problem": _text(data.get("problem")),
        "mvp": _lines(data.get("mvp")),
        "later": _lines(data.get("later")),
        "never": _lines(data.get("never")),
        "success": _lines(data.get("success")),
        "features": _features(data.get("features")),
        "updated_at": _text(data.get("updated_at"), 80),
    }


def path(hub: Path) -> Path:
    return hub / FILE_NAME


def load(hub: Path) -> tuple[dict[str, Any], bool]:
    file = path(hub)
    if not file.is_file():
        return normalize({}), False
    try:
        data = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return normalize({}), False
    return normalize(data), True


def save(hub: Path, payload: dict[str, Any]) -> dict[str, Any]:
    data = normalize(payload)
    data["updated_at"] = _now()
    file = path(hub)
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return data
