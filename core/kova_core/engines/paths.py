"""Per-project engine executable overrides.

Portable engines are often installed outside PATH. The project can record the
executable path in `.hub/engine-paths.json` without changing global environment
variables.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

FILE_NAME = "engine-paths.json"
SUPPORTED = {"godot", "unity", "unreal", "rpgmaker"}


def path(hub: Path) -> Path:
    return hub / FILE_NAME


def load(hub: Path) -> dict[str, str]:
    target = path(hub)
    if not target.is_file():
        return {}
    try:
        payload = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(payload, dict):
        return {}
    result: dict[str, str] = {}
    for key, value in payload.items():
        name = str(key or "").strip().lower()
        executable = str(value or "").strip()
        if name in SUPPORTED and executable:
            result[name] = executable
    return result


def save(hub: Path, updates: dict[str, str]) -> dict[str, str]:
    current = load(hub)
    for key, value in updates.items():
        name = str(key or "").strip().lower()
        executable = str(value or "").strip()
        if name not in SUPPORTED:
            continue
        if executable:
            current[name] = executable
        else:
            current.pop(name, None)
    target = path(hub)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(current, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return current


def override(hub: Path, engine: str) -> str:
    return load(hub).get(str(engine or "").lower(), "")
