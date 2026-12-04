"""Project-defined stack profile.

The profile is intentionally free-form. Kova must not assume Next.js, Payload,
Postgres, Godot or any other stack. The project records what it uses and the
profile is injected into prompts and checks.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

FILE_NAME = "project-profile.json"
PROFILE_VERSION = 1

PROFILE_KINDS = {
    "game",
    "web",
    "ecommerce",
    "app",
    "tool",
    "library",
    "other",
}

DEFAULT_PROFILE: dict[str, Any] = {
    "version": PROFILE_VERSION,
    "kind": "other",
    "summary": "",
    "stack": {},
    "packs": [],
    "validation": {},
    "notes": "",
    "updated_at": "",
}


def profile_path(hub: Path) -> Path:
    return hub / FILE_NAME


def _string_map(value: Any, limit: int = 120) -> dict[str, str]:
    if not isinstance(value, dict):
        return {}
    result: dict[str, str] = {}
    for key, item in value.items():
        name = str(key or "").strip()[:60]
        if not name:
            continue
        text = str(item or "").strip()[:limit]
        if text:
            result[name] = text
    return result


def normalize_profile(payload: dict[str, Any] | None) -> dict[str, Any]:
    data = dict(DEFAULT_PROFILE)
    if isinstance(payload, dict):
        data.update(payload)
    kind = str(data.get("kind") or "other").strip().lower()
    data["kind"] = kind if kind in PROFILE_KINDS else "other"
    data["summary"] = str(data.get("summary") or "").strip()[:2000]
    data["notes"] = str(data.get("notes") or "").strip()[:4000]
    data["stack"] = _string_map(data.get("stack"))
    data["validation"] = _string_map(data.get("validation"), limit=500)
    packs = data.get("packs") or []
    data["packs"] = list(
        dict.fromkeys(str(item).strip() for item in packs if str(item).strip())
    )[:50]
    data["version"] = PROFILE_VERSION
    data["updated_at"] = str(data.get("updated_at") or "")
    return data


def load_profile(hub: Path) -> dict[str, Any]:
    path = profile_path(hub)
    if not path.is_file():
        return normalize_profile({})
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return normalize_profile({})
    return normalize_profile(payload if isinstance(payload, dict) else {})


def save_profile(hub: Path, payload: dict[str, Any]) -> dict[str, Any]:
    data = normalize_profile(payload)
    data["updated_at"] = datetime.now(timezone.utc).astimezone().isoformat(
        timespec="seconds"
    )
    path = profile_path(hub)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)
    if any(
        [
            data.get("summary"),
            data.get("stack"),
            data.get("packs"),
            data.get("validation"),
            data.get("notes"),
        ]
    ):
        try:
            from .storage.projects import load_project, save_project

            project = load_project(hub)
            if project.setup_needed:
                project.setup_needed = False
                save_project(hub, project)
        except (OSError, ValueError):
            pass
    return data


def context_text(hub: Path, max_chars: int = 2000) -> str:
    profile = load_profile(hub)
    if not any(
        [
            profile.get("summary"),
            profile.get("stack"),
            profile.get("packs"),
            profile.get("notes"),
        ]
    ):
        return ""
    lines = ["## Профиль проекта"]
    if profile.get("kind") and profile["kind"] != "other":
        lines.append(f"Тип: {profile['kind']}")
    if profile.get("summary"):
        lines.append(f"Кратко: {profile['summary']}")
    stack = profile.get("stack") or {}
    if stack:
        lines.append("Стек: " + ", ".join(f"{key}={value}" for key, value in stack.items()))
    packs = profile.get("packs") or []
    if packs:
        lines.append("Включённые паки: " + ", ".join(packs))
    validation = profile.get("validation") or {}
    if validation:
        lines.append(
            "Проверки: " + ", ".join(f"{key}={value}" for key, value in validation.items())
        )
    if profile.get("notes"):
        lines.append("Заметки: " + str(profile["notes"]))
    text = "\n".join(lines)
    return text[:max_chars]
