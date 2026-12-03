"""Detect project files changed outside Kova.

The deterministic project index stores path, size and modified time. Comparing it
with the current folder gives a cheap "changed outside Kova" inbox without an OS
watcher. Acknowledge reindexes the project.
"""
from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import project_index

MAX_ROWS = 200


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _scan(root: Path) -> dict[str, dict[str, Any]]:
    rows: dict[str, dict[str, Any]] = {}
    count = 0
    for current, dirs, files in os.walk(root):
        dirs[:] = [
            name
            for name in dirs
            if name not in project_index.IGNORED_DIRS and not name.startswith(".cache")
        ]
        base = Path(current)
        for name in files:
            path = base / name
            try:
                relative = path.relative_to(root).as_posix()
                stat = path.stat()
            except (OSError, ValueError):
                continue
            rows[relative] = {
                "path": relative,
                "size": stat.st_size,
                "mtime_ns": stat.st_mtime_ns,
                "modified_at": datetime.fromtimestamp(
                    stat.st_mtime, tz=timezone.utc
                ).astimezone().isoformat(timespec="seconds"),
            }
            count += 1
            if count >= project_index.MAX_FILES:
                return rows
    return rows


def detect(hub: Path) -> dict[str, Any]:
    root = hub.parent.resolve()
    index_path = hub / "memory" / "files.json"
    if not index_path.is_file():
        project_index.scan(hub)
        return {
            "generated_at": _now(),
            "initialized": True,
            "total": 0,
            "added": [],
            "modified": [],
            "deleted": [],
            "counts": {"added": 0, "modified": 0, "deleted": 0},
        }
    data = project_index.load_index(hub)
    before = {
        str(row.get("path")): row
        for row in data.get("files") or []
        if isinstance(row, dict) and row.get("path")
    }
    after = _scan(root)
    added = [row for path, row in after.items() if path not in before]
    modified = []
    for path, row in after.items():
        previous = before.get(path)
        if previous is None:
            continue
        changed = int(row["size"]) != int(previous.get("size") or 0)
        if not changed and previous.get("mtime_ns") is not None:
            changed = int(row["mtime_ns"]) != int(previous.get("mtime_ns") or 0)
        if not changed:
            changed = str(row["modified_at"]) != str(previous.get("modified_at") or "")
        if changed:
            modified.append(row)
    deleted = [
        {"path": path, "size": int(row.get("size") or 0)}
        for path, row in before.items()
        if path not in after
    ]
    added.sort(key=lambda row: row["path"])
    modified.sort(key=lambda row: row["path"])
    deleted.sort(key=lambda row: row["path"])
    total = len(added) + len(modified) + len(deleted)
    return {
        "generated_at": _now(),
        "initialized": False,
        "total": total,
        "added": added[:MAX_ROWS],
        "modified": modified[:MAX_ROWS],
        "deleted": deleted[:MAX_ROWS],
        "counts": {
            "added": len(added),
            "modified": len(modified),
            "deleted": len(deleted),
        },
    }


def acknowledge(hub: Path) -> dict[str, Any]:
    data = project_index.scan(hub)
    return {
        "acknowledged_at": _now(),
        "files": len(data.get("files") or []),
        "updated_at": data.get("updated_at", ""),
    }
