"""Compact project map and relevant document excerpts for chat prompts.

The chat must not pretend it has read the whole repository. This module gives
the model a cheap map of the project plus a few document fragments that match
the current question. CLI agents can still read the actual files themselves.
"""

from __future__ import annotations

import re
from collections import Counter
from pathlib import Path
from typing import Any

DOC_SUFFIXES = {".md", ".markdown", ".txt", ".rst"}
DOC_NAMES = {
    "readme.md",
    "readme.ru.md",
    "agents.md",
    "contributing.md",
    "architecture.md",
    "changelog.md",
}
IGNORED_DIRS = {
    ".git",
    ".hub",
    "node_modules",
    "__pycache__",
    ".venv",
    "venv",
    "dist",
    "build",
    "target",
    ".next",
    ".cache",
    "Library",
    "Temp",
    "Intermediate",
    "Saved",
    "Binaries",
    "obj",
    "bin",
}
MAX_DOC_FILES = 60
MAX_DOC_CHARS = 200_000
MAX_EXCERPTS = 5
MAX_EXCERPT_CHARS = 900
MAX_CONTEXT_CHARS = 6_000
STOPWORDS = {
    "как",
    "что",
    "где",
    "когда",
    "зачем",
    "почему",
    "это",
    "для",
    "или",
    "при",
    "над",
    "под",
    "мне",
    "нам",
    "тебе",
    "если",
    "чтобы",
    "можно",
    "нужно",
    "надо",
    "проект",
    "проекта",
    "проекте",
    "сделать",
    "расскажи",
    "объясни",
    "покажи",
    "the",
    "and",
    "for",
    "with",
    "from",
    "this",
    "that",
    "how",
    "what",
    "where",
    "when",
}


def _terms(value: str) -> list[str]:
    words = re.findall(r"[a-zа-яё0-9_\-]{3,}", value.lower())
    return [
        word
        for word in dict.fromkeys(words)
        if word not in STOPWORDS and len(word) >= 3
    ]


def _doc_paths(root: Path) -> list[Path]:
    rows: list[Path] = []
    seen: set[Path] = set()

    def add(path: Path) -> None:
        if path in seen or not path.is_file():
            return
        if path.suffix.lower() not in DOC_SUFFIXES:
            return
        seen.add(path)
        rows.append(path)

    for name in sorted(DOC_NAMES):
        add(root / name)
    docs = root / "docs"
    if docs.is_dir():
        for path in sorted(docs.rglob("*")):
            if any(part in IGNORED_DIRS for part in path.relative_to(docs).parts):
                continue
            if path.is_file() and path.suffix.lower() in DOC_SUFFIXES:
                add(path)
                if len(rows) >= MAX_DOC_FILES:
                    break
    for name in ("PROJECT.md", "CONTEXT.md", "NOTES.md"):
        add(root / name)
    return rows[:MAX_DOC_FILES]


def _chunks(path: Path, relative: str) -> list[dict[str, Any]]:
    try:
        text = path.read_text(encoding="utf-8", errors="replace")[:MAX_DOC_CHARS]
    except OSError:
        return []
    chunks: list[dict[str, Any]] = []
    heading = ""
    buffer: list[str] = []

    def flush() -> None:
        nonlocal buffer
        body = "\n".join(buffer).strip()
        if body:
            chunks.append({"path": relative, "heading": heading, "text": body})
        buffer = []

    for line in text.splitlines():
        match = re.match(r"^(#{1,4})\s+(.+?)\s*$", line)
        if match:
            flush()
            heading = match.group(2).strip()[:120]
            continue
        buffer.append(line)
    flush()
    return chunks


def _score(chunk: dict[str, Any], terms: list[str]) -> int:
    heading = str(chunk.get("heading") or "").lower()
    body = str(chunk.get("text") or "").lower()
    score = 0
    for term in terms:
        score += heading.count(term) * 5
        score += min(body.count(term), 12)
    if str(chunk.get("path") or "").lower().startswith("readme"):
        score += 2
    if "/docs/" in f"/{chunk.get('path')}":
        score += 1
    return score


def _excerpt(text: str, terms: list[str]) -> str:
    clean = re.sub(r"\s+", " ", text).strip()
    if len(clean) <= MAX_EXCERPT_CHARS:
        return clean
    lower = clean.lower()
    position = -1
    for term in terms:
        found = lower.find(term)
        if found >= 0 and (position < 0 or found < position):
            position = found
    if position < 0:
        return clean[:MAX_EXCERPT_CHARS].rstrip() + "…"
    start = max(0, position - 220)
    end = min(len(clean), start + MAX_EXCERPT_CHARS)
    prefix = "…" if start else ""
    suffix = "…" if end < len(clean) else ""
    return prefix + clean[start:end].strip() + suffix


def _project_map(hub: Path) -> str:
    from . import project_index
    from .storage.projects import load_project

    project = load_project(hub)
    try:
        data = project_index.load_index(hub)
    except (OSError, ValueError):
        data = {"files": []}
    files = [row for row in data.get("files") or [] if isinstance(row, dict)]
    counts = Counter(str(row.get("kind") or "other") for row in files)
    dirs = Counter(
        str(row.get("path") or "").split("/", 1)[0]
        for row in files
        if "/" in str(row.get("path") or "")
    )
    docs = [
        str(row.get("path") or "")
        for row in files
        if str(row.get("kind") or "") == "document"
    ][:10]
    lines = [
        "## Карта проекта",
        f"Проект: {project.name} · движок: {project.engine.value}",
        f"Файлов в индексе: {len(files)}"
        + (
            " · "
            + ", ".join(f"{key}: {value}" for key, value in sorted(counts.items()))
            if counts
            else ""
        ),
    ]
    if dirs:
        lines.append(
            "Основные папки: "
            + ", ".join(f"{name}/ ({count})" for name, count in dirs.most_common(8))
        )
    if docs:
        lines.append("Документы: " + ", ".join(docs))
    return "\n".join(lines)


def prompt_context(hub: Path, query: str) -> str:
    """Return a compact project map plus question-relevant document excerpts."""
    root = hub.parent
    terms = _terms(query)
    rows: list[dict[str, Any]] = []
    for path in _doc_paths(root):
        try:
            relative = path.relative_to(root).as_posix()
        except ValueError:
            continue
        for chunk in _chunks(path, relative):
            score = _score(chunk, terms)
            if score > 0:
                rows.append({**chunk, "score": score})

    rows.sort(key=lambda item: (-int(item["score"]), len(str(item["path"]))))
    selected: list[dict[str, Any]] = []
    used_paths: dict[str, int] = {}
    for row in rows:
        path = str(row["path"])
        if used_paths.get(path, 0) >= 2:
            continue
        used_paths[path] = used_paths.get(path, 0) + 1
        selected.append(row)
        if len(selected) >= MAX_EXCERPTS:
            break

    if not selected:
        readme = next((path for path in _doc_paths(root) if path.name.lower().startswith("readme")), None)
        if readme is not None:
            try:
                relative = readme.relative_to(root).as_posix()
            except ValueError:
                relative = readme.name
            selected = [
                {
                    "path": relative,
                    "heading": "",
                    "text": readme.read_text(encoding="utf-8", errors="replace")[:MAX_EXCERPT_CHARS],
                }
            ]

    parts = [_project_map(hub)]
    if selected:
        parts.append("")
        parts.append("## Материалы по запросу")
        for row in selected:
            heading = f" → «{row['heading']}»" if row.get("heading") else ""
            parts.append(f"### {row['path']}{heading}")
            parts.append(_excerpt(str(row.get("text") or ""), terms))
    text = "\n".join(parts).strip()
    if len(text) > MAX_CONTEXT_CHARS:
        text = text[:MAX_CONTEXT_CHARS].rstrip() + "…"
    return text


DOC_LINK_IDS = [
    "home",
    "install",
    "first-project",
    "chat",
    "readiness",
    "cli",
    "api",
    "engines",
    "faq",
    "tasks",
    "canvas",
    "review",
    "projects",
    "memory",
    "assets",
    "snapshots",
    "agents",
    "doctor",
    "settings",
]

VIDEO_LINK_IDS = [
    "home",
    "readiness",
    "first-project",
    "chat",
    "agents",
    "tasks",
    "assets",
    "snapshots",
    "night",
    "docs",
    "settings",
]

SCREEN_LINK_IDS = [
    "home",
    "tasks",
    "agents",
    "assets",
    "review",
    "snapshots",
    "memory",
    "files",
    "docs",
    "projects",
    "settings",
    "night",
    "doctor",
    "editor",
]


def links_guide() -> str:
    nl = chr(10)
    return nl.join(
        [
            "## Внутренние ссылки в чате",
            "Можно давать ссылки на разделы приложения и документацию в формате Markdown:",
            "- `[Готовность проекта](kova://docs/readiness)` — раздел документации.",
            "- `[Открыть Агенты](kova://screen/agents)` — экран приложения.",
            "- `[Видео: готовность проекта](kova://video/readiness)` — видео с субтитрами.",
            "Допустимые docs id: " + ", ".join(DOC_LINK_IDS) + ".",
            "Допустимые screen id: " + ", ".join(SCREEN_LINK_IDS) + ".",
            "Допустимые video id: " + ", ".join(VIDEO_LINK_IDS) + ".",
            "Не выдумывай другие kova:// ссылки. Если пользователь просит видео, дай ссылку "
            "на подходящий video id и коротко скажи, что субтитры переключаются RU / EN / UK.",
        ]
    )
