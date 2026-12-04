from __future__ import annotations

import mimetypes
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel

from ..deps import require_hub
from ...security.paths import resolve_inside

router = APIRouter(prefix="/files", tags=["files"])

IGNORED_DIRS = {
    ".hub",
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    "__pycache__",
    ".venv",
    "venv",
    ".idea",
    ".vscode",
    "dist",
    "build",
    ".next",
    ".cache",
}
IGNORED_FILES = {".DS_Store", "Thumbs.db"}
SENSITIVE_NAMES = {".env", "secrets.json", "credentials.json"}
SENSITIVE_SUFFIXES = {".pem", ".key", ".p12", ".pfx"}
TEXT_SUFFIXES = {
    ".md",
    ".markdown",
    ".txt",
    ".json",
    ".jsonl",
    ".yaml",
    ".yml",
    ".toml",
    ".ini",
    ".cfg",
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
    ".tscn",
    ".tres",
    ".godot",
    ".shader",
    ".gdshader",
    ".gitignore",
}
MAX_TEXT = 3_000_000


class FileEntry(BaseModel):
    name: str
    path: str
    kind: str
    size: int = 0
    modified_at: str = ""


class FileTree(BaseModel):
    path: str
    parent: str
    entries: list[FileEntry]


class FileContent(BaseModel):
    path: str
    name: str
    size: int
    modified_at: str
    kind: str
    text: str = ""


def _stamp(path: Path) -> str:
    try:
        return datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc).isoformat()
    except OSError:
        return ""


def _ignored(name: str) -> bool:
    lowered = name.lower()
    return (
        name in IGNORED_FILES
        or name in SENSITIVE_NAMES
        or lowered.startswith(".env.")
        or any(lowered.endswith(suffix) for suffix in SENSITIVE_SUFFIXES)
    )


def _target(hub: Path, rel: str) -> tuple[Path, Path]:
    root = hub.parent.resolve()
    try:
        target = resolve_inside(root, rel or ".")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    relative = target.relative_to(root)
    if any(part in IGNORED_DIRS for part in relative.parts):
        raise HTTPException(status_code=403, detail="папка скрыта")
    if _ignored(target.name):
        raise HTTPException(status_code=403, detail="файл скрыт")
    return root, target


def _relative(root: Path, target: Path) -> str:
    return target.relative_to(root).as_posix()


@router.get("/tree", response_model=FileTree)
def tree(path: str = Query(default=""), hub: Path = Depends(require_hub)) -> FileTree:
    root, target = _target(hub, path)
    if not target.is_dir():
        raise HTTPException(status_code=400, detail="это не папка")
    entries: list[FileEntry] = []
    try:
        children = sorted(
            target.iterdir(),
            key=lambda item: (not item.is_dir(), item.name.lower()),
        )
    except OSError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    for child in children:
        if child.name in IGNORED_DIRS or _ignored(child.name):
            continue
        try:
            is_dir = child.is_dir()
            size = 0 if is_dir else child.stat().st_size
        except OSError:
            continue
        entries.append(
            FileEntry(
                name=child.name,
                path=_relative(root, child),
                kind="dir" if is_dir else "file",
                size=size,
                modified_at=_stamp(child),
            )
        )
        if len(entries) >= 500:
            break
    current = _relative(root, target) if target != root else ""
    parent = _relative(root, target.parent) if target != root else ""
    return FileTree(path=current, parent=parent, entries=entries)


@router.get("/content", response_model=FileContent)
def content(path: str = Query(...), hub: Path = Depends(require_hub)) -> FileContent:
    root, target = _target(hub, path)
    if not target.is_file():
        raise HTTPException(status_code=404, detail="файл не найден")
    suffix = target.suffix.lower()
    mime, _ = mimetypes.guess_type(target.name)
    if mime and mime.startswith("image/"):
        kind = "image"
    elif suffix in TEXT_SUFFIXES or target.name in {".gitignore"}:
        kind = "markdown" if suffix in {".md", ".markdown"} else "text"
    else:
        kind = "binary"
    text = ""
    if kind in {"markdown", "text"}:
        try:
            size = target.stat().st_size
            if size > MAX_TEXT:
                kind = "binary"
            else:
                text = target.read_text(encoding="utf-8", errors="replace")
        except OSError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    try:
        size = target.stat().st_size
    except OSError:
        size = 0
    return FileContent(
        path=_relative(root, target),
        name=target.name,
        size=size,
        modified_at=_stamp(target),
        kind=kind,
        text=text,
    )


@router.get("/raw")
def raw(path: str = Query(...), hub: Path = Depends(require_hub)) -> FileResponse:
    _, target = _target(hub, path)
    if not target.is_file():
        raise HTTPException(status_code=404, detail="файл не найден")
    media_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
    return FileResponse(target, media_type=media_type)
