"""Deterministic project file index and task context packs.

The index is stored inside the project at `.hub/memory/files.json`. It is a
map of source files and generated assets, not a semantic code database.
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

INDEX_VERSION = 1
MAX_FILES = 20_000
MAX_SNIPPET = 700

IGNORED_DIRS = {
    ".hub",
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    "__pycache__",
    ".venv",
    "venv",
    ".venv",
    ".idea",
    ".vscode",
    ".vs",
    "dist",
    "build",
    "target",
    ".next",
    ".cache",
    "binaries",
    "bin",
    "obj",
    "Library",
    "Logs",
    "Temp",
    "DerivedDataCache",
    "Intermediate",
    "Saved",
}
TEXT_EXTS = {
    ".md",
    ".markdown",
    ".txt",
    ".json",
    ".jsonl",
    ".yaml",
    ".yml",
    ".toml",
    ".ini",
    ".csv",
    ".py",
    ".js",
    ".mjs",
    ".ts",
    ".tsx",
    ".jsx",
    ".css",
    ".scss",
    ".html",
    ".xml",
    ".svg",
    ".gd",
    ".lua",
    ".luau",
    ".cs",
    ".cpp",
    ".c",
    ".h",
    ".hpp",
    ".sh",
    ".ps1",
    ".bat",
    ".glsl",
    ".vert",
    ".frag",
}
CODE_EXTS = {
    ".py",
    ".js",
    ".mjs",
    ".ts",
    ".tsx",
    ".jsx",
    ".cs",
    ".cpp",
    ".c",
    ".h",
    ".hpp",
    ".gd",
    ".lua",
    ".luau",
    ".sh",
    ".ps1",
    ".css",
    ".html",
}
MODEL_EXTS = {".blend", ".fbx", ".glb", ".gltf", ".obj", ".rbxm", ".rbxmx", ".uasset", ".unity"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".tga", ".bmp", ".gif", ".exr"}
DOC_EXTS = {".md", ".markdown", ".txt", ".pdf", ".doc", ".docx"}
STOPWORDS = {
    "задача",
    "сделать",
    "создать",
    "описать",
    "проект",
    "проекта",
    "нужно",
    "надо",
    "для",
    "чтобы",
    "это",
    "как",
    "что",
    "все",
    "всё",
    "the",
    "and",
    "for",
    "with",
    "from",
    "this",
    "that",
    "create",
    "make",
    "task",
    "project",
}


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _index_path(hub: Path) -> Path:
    return hub / "memory" / "files.json"


def _kind(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix in MODEL_EXTS:
        return "model"
    if suffix in IMAGE_EXTS:
        return "image"
    if suffix in DOC_EXTS or suffix in {".md", ".markdown"}:
        return "document"
    if suffix in CODE_EXTS:
        return "code"
    if suffix in TEXT_EXTS:
        return "text"
    return "other"


def _terms(value: str) -> list[str]:
    words = re.findall(r"[a-zа-яё0-9_\-]{3,}", value.lower())
    return [
        word
        for word in dict.fromkeys(words)
        if word not in STOPWORDS and len(word) >= 3
    ]


def scan(hub: Path) -> dict[str, Any]:
    root = hub.parent.resolve()
    rows: list[dict[str, Any]] = []
    for current, dirs, files in os.walk(root):
        dirs[:] = [
            name
            for name in dirs
            if name not in IGNORED_DIRS and not name.startswith(".cache")
        ]
        base = Path(current)
        for name in files:
            path = base / name
            try:
                relative = path.relative_to(root).as_posix()
                stat = path.stat()
            except (OSError, ValueError):
                continue
            rows.append(
                {
                    "path": relative,
                    "kind": _kind(path),
                    "ext": path.suffix.lower(),
                    "size": stat.st_size,
                    "mtime_ns": stat.st_mtime_ns,
                    "modified_at": datetime.fromtimestamp(
                        stat.st_mtime, tz=timezone.utc
                    ).astimezone().isoformat(timespec="seconds"),
                }
            )
            if len(rows) >= MAX_FILES:
                break
        if len(rows) >= MAX_FILES:
            break
    rows.sort(key=lambda row: row["path"].lower())
    data = {"version": INDEX_VERSION, "updated_at": _now(), "files": rows}
    target = _index_path(hub)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(target)
    return data


def load_index(hub: Path, refresh: bool = False) -> dict[str, Any]:
    path = _index_path(hub)
    if not refresh and path.is_file():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict) and data.get("version") == INDEX_VERSION:
                return data
        except (OSError, ValueError):
            pass
    return scan(hub)


def search(hub: Path, query: str = "", kind: str = "", limit: int = 100) -> dict[str, Any]:
    data = load_index(hub)
    rows = data.get("files") or []
    value = query.strip().lower()
    if kind:
        rows = [row for row in rows if row.get("kind") == kind]
    if value:
        rows = [row for row in rows if value in str(row.get("path") or "").lower()]
    counts: dict[str, int] = {}
    for row in data.get("files") or []:
        key = str(row.get("kind") or "other")
        counts[key] = counts.get(key, 0) + 1
    return {
        "updated_at": data.get("updated_at", ""),
        "total": len(data.get("files") or []),
        "counts": counts,
        "files": rows[: max(1, min(limit, 500))],
    }


def _snippet(root: Path, relative: str, size: int) -> str:
    if size > 200_000:
        return ""
    path = root / relative
    suffix = path.suffix.lower()
    if suffix not in TEXT_EXTS:
        return ""
    try:
        text = path.read_text(encoding="utf-8", errors="replace").strip()
    except OSError:
        return ""
    text = re.sub(r"\s+", " ", text)
    return text[:MAX_SNIPPET]


def context_pack(hub: Path, task: Any, max_files: int = 12) -> dict[str, Any]:
    from . import project_memory

    data = load_index(hub)
    memory = project_memory.snapshot(hub)
    task_id = str(getattr(task, "id", "") or "")
    module = project_memory.module_name(task)
    task_row = memory.get("tasks", {}).get(task_id) or {}
    query_parts = [
        str(getattr(task, "title", "") or ""),
        str(getattr(task, "goal", "") or ""),
        module,
        str(task_row.get("source_artifact_path") or ""),
    ]
    terms = _terms(" ".join(query_parts))
    module_rows = memory.get("modules", {}).get(module) or {}
    preferred = set(module_rows.get("files") or [])
    preferred.update(task_row.get("files") or [])
    exact_paths = {
        str(task_row.get("source_artifact_path") or ""),
        *(str(item) for item in (task_row.get("files") or [])),
    }
    rows: list[dict[str, Any]] = []
    for row in data.get("files") or []:
        path = str(row.get("path") or "")
        if not path:
            continue
        lowered = path.lower()
        score = 0
        if path in exact_paths:
            score += 100
        if path in preferred:
            score += 40
        if module and module.lower() in lowered:
            score += 20
        for term in terms:
            if term in lowered:
                score += 6
        kind = str(row.get("kind") or "")
        task_type = str(getattr(getattr(task, "type", None), "value", ""))
        if task_type in {"document", "design"} and kind == "document":
            score += 8
        if task_type in {"code", "level", "export"} and kind in {"code", "text"}:
            score += 6
        if task_type in {"model", "animation", "texture"} and kind == "model":
            score += 6
        if kind == "other" or kind == "image":
            score -= 2
        if score <= 0:
            continue
        rows.append({**row, "score": score})
    rows.sort(key=lambda item: (-int(item.get("score") or 0), -int(item.get("size") or 0), str(item.get("path") or "")))
    selected = rows[: max(1, min(max_files, 40))]
    root = hub.parent.resolve()
    for row in selected:
        row["snippet"] = _snippet(root, str(row.get("path") or ""), int(row.get("size") or 0))
    chars = sum(len(str(row.get("snippet") or "")) for row in selected)
    return {
        "task_id": task_id,
        "module": module,
        "terms": terms,
        "files": selected,
        "estimated_tokens": max(0, chars // 4),
        "total_indexed": len(data.get("files") or []),
    }

def context_text(hub: Path, task: Any, max_files: int = 8) -> str:
    try:
        pack = context_pack(hub, task, max_files=max_files)
    except (OSError, ValueError):
        return ""
    selected = pack.get("files") or []
    if not selected:
        return ""
    lines = ["## Файлы проекта для этой задачи"]
    for row in selected:
        lines.append(
            f"- `{row.get('path')}` · {row.get('kind')} · {int(row.get('size') or 0)} Б"
        )
    return "\n".join(lines)
