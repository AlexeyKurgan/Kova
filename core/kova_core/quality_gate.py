"""Deterministic production quality gates for project changes.

This module answers three questions before a run reaches the project:

1. Is every changed file in a place where the project expects it?
2. Did the agent leave junk, duplicates or empty files behind?
3. Did the run stay inside the task boundaries and the diff budget?

It is deliberately conservative: findings are reported as ``attention`` or
``blocked`` and nothing is deleted. Hygiene findings can be moved to the
recycle bin through a separate, explicit action.
"""
from __future__ import annotations

import fnmatch
import hashlib
import json
import os
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

RULES_FILE = "project.rules.json"
RULES_VERSION = 1
MAX_HASH_BYTES = 8 * 1024 * 1024
MAX_SCAN_FILES = 20_000
MAX_REPORT_FILES = 300
MAX_DUPLICATE_GROUPS = 100
MAX_EMPTY_DIRS = 200
MAX_UNUSED = 100

CODE_EXTS = {
    ".py",
    ".js",
    ".mjs",
    ".cjs",
    ".ts",
    ".tsx",
    ".jsx",
    ".vue",
    ".svelte",
    ".cs",
    ".cpp",
    ".cc",
    ".c",
    ".h",
    ".hpp",
    ".gd",
    ".lua",
    ".luau",
    ".go",
    ".rs",
    ".java",
    ".kt",
    ".php",
    ".rb",
    ".swift",
    ".sh",
    ".ps1",
    ".bat",
    ".css",
    ".scss",
    ".sass",
    ".less",
    ".html",
    ".glsl",
    ".vert",
    ".frag",
}
ASSET_EXTS = {
    ".glb",
    ".gltf",
    ".fbx",
    ".obj",
    ".blend",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".gif",
    ".svg",
    ".tga",
    ".exr",
    ".hdr",
    ".wav",
    ".mp3",
    ".ogg",
    ".flac",
    ".mp4",
    ".webm",
    ".ttf",
    ".otf",
    ".woff",
    ".woff2",
}
DOC_EXTS = {".md", ".markdown", ".txt", ".rst", ".adoc", ".pdf"}
CONFIG_EXTS = {".json", ".jsonl", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".env"}
UNEXPECTED_BINARY_EXTS = {
    ".exe",
    ".dll",
    ".so",
    ".dylib",
    ".msi",
    ".dmg",
    ".pkg",
    ".iso",
    ".zip",
    ".7z",
    ".rar",
    ".tar",
    ".gz",
    ".bin",
}
JUNK_SUFFIXES = {".bak", ".orig", ".old", ".rej", ".save", ".backup", ".tmp", ".temp", ".part", ".crdownload", ".swp", ".swo"}
LOG_SUFFIXES = {".log", ".dump"}
DATABASE_SUFFIXES = {".sqlite", ".sqlite3", ".db"}
SYSTEM_NAMES = {".ds_store", "thumbs.db", "desktop.ini"}
COPY_RE = re.compile(r"(?:^|[\s_-])(copy(?:[ _-]?\d+)?|\(\d+\)|копия)(?:$|[\s_.-])", re.IGNORECASE)
PASCAL_RE = re.compile(r"^[A-Z][A-Za-z0-9]*$")
SNAKE_RE = re.compile(r"^[a-z0-9][a-z0-9_-]*$")
KEBAB_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
UPPER_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]*$")
SECRET_NAMES = {".env", "secrets.json", "credentials.json", "id_rsa", "id_ed25519"}
SECRET_SUFFIXES = {".pem", ".key", ".p12", ".pfx"}
DEPENDENCY_FILES = {
    "package.json",
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "requirements.txt",
    "pipfile",
    "pipfile.lock",
    "pyproject.toml",
    "poetry.lock",
    "cargo.toml",
    "cargo.lock",
    "go.mod",
    "go.sum",
    "composer.json",
    "composer.lock",
    "gemfile",
    "gemfile.lock",
}

IGNORED_DIRS = {
    ".git",
    ".hg",
    ".svn",
    ".hub",
    "node_modules",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    ".venv",
    "venv",
    "env",
    ".idea",
    ".vscode",
    ".vs",
    "dist",
    "build",
    "out",
    "target",
    ".next",
    ".nuxt",
    ".svelte-kit",
    ".cache",
    ".turbo",
    ".parcel-cache",
    "coverage",
    "Library",
    "Temp",
    "Obj",
    "obj",
    "Logs",
    "Binaries",
    "Intermediate",
    "Saved",
    "DerivedDataCache",
    ".godot",
    ".import",
}
ENTRY_NAMES = {
    "index",
    "main",
    "app",
    "page",
    "layout",
    "route",
    "route-group",
    "template",
    "loading",
    "error",
    "not-found",
    "middleware",
    "instrumentation",
    "__init__",
    "conftest",
    "setup",
    "manage",
    "settings",
    "urls",
    "wsgi",
    "asgi",
    "program",
    "startup",
    "vite.config",
    "next.config",
    "tailwind.config",
    "postcss.config",
    "tsconfig",
    "package",
    "pnpm-workspace",
    "turbo",
    "dockerfile",
    "makefile",
}
SKIP_UNUSED_EXTS = {".d.ts", ".min.js", ".min.css"}

DEFAULT_RULES: dict[str, Any] = {
    "version": RULES_VERSION,
    "enabled": True,
    "folders": {
        "code": [
            "src",
            "app",
            "apps",
            "components",
            "lib",
            "server",
            "api",
            "packages",
            "scripts",
            "scenes",
            "addons",
            "Source",
            "Config",
            "Plugins",
            "Editor",
        ],
        "assets": [
            "assets",
            "public",
            "static",
            "content",
            "Content",
            "resources",
            "art",
            "audio",
            "models",
            "textures",
        ],
        "docs": ["docs", "documentation"],
        "tests": ["tests", "test", "e2e", "__tests__", "spec", "specs"],
        "extra": [
            "config",
            "configs",
            "migrations",
            "prisma",
            "drizzle",
            "infra",
            "deploy",
            "tools",
            "shared",
            "features",
            "entities",
            "widgets",
            "pages",
        ],
        "forbidden": [
            ".git",
            ".hub",
            "node_modules",
            "dist",
            "build",
            "out",
            "target",
            ".next",
            ".nuxt",
            ".svelte-kit",
            "coverage",
            "__pycache__",
            ".venv",
            "venv",
            "Library",
            "Temp",
            "Logs",
            "Binaries",
            "Intermediate",
            "Saved",
            "DerivedDataCache",
            ".godot",
        ],
    },
    "naming": {
        "components": "PascalCase",
        "assets": "snake_case",
        "docs": "kebab-case",
    },
    "budgets": {
        "maxFiles": 40,
        "maxLines": 2000,
        "maxBinaryMb": 25,
    },
    "dependencies": {"requireApproval": True},
}


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def rules_path(root: Path) -> Path:
    return root / RULES_FILE


def _deep_merge(base: dict[str, Any], incoming: dict[str, Any]) -> dict[str, Any]:
    merged = json.loads(json.dumps(base))
    for key, value in incoming.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = _deep_merge(merged[key], value)
        else:
            merged[key] = value
    return merged


def normalize_rules(payload: dict[str, Any] | None) -> dict[str, Any]:
    data = _deep_merge(DEFAULT_RULES, payload or {})
    data["version"] = RULES_VERSION
    data["enabled"] = bool(data.get("enabled", True))
    folders = data.get("folders") or {}
    for key in ("code", "assets", "docs", "tests", "extra", "forbidden"):
        values = folders.get(key) or []
        folders[key] = list(dict.fromkeys(str(item).strip() for item in values if str(item).strip()))
    data["folders"] = folders
    budgets = data.get("budgets") or {}
    budgets["maxFiles"] = max(1, min(2000, int(budgets.get("maxFiles") or 40)))
    budgets["maxLines"] = max(1, min(1_000_000, int(budgets.get("maxLines") or 2000)))
    budgets["maxBinaryMb"] = max(1, min(4096, int(budgets.get("maxBinaryMb") or 25)))
    data["budgets"] = budgets
    naming = data.get("naming") or {}
    data["naming"] = {
        "components": str(naming.get("components") or "PascalCase"),
        "assets": str(naming.get("assets") or "snake_case"),
        "docs": str(naming.get("docs") or "kebab-case"),
    }
    dependencies = data.get("dependencies") or {}
    data["dependencies"] = {"requireApproval": bool(dependencies.get("requireApproval", True))}
    return data


def load_rules(root: Path) -> dict[str, Any]:
    path = rules_path(root)
    if not path.is_file():
        return normalize_rules({})
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return normalize_rules({})
    if not isinstance(payload, dict):
        return normalize_rules({})
    return normalize_rules(payload)


def save_rules(root: Path, payload: dict[str, Any]) -> dict[str, Any]:
    data = normalize_rules(payload)
    path = rules_path(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)
    return data


def _parts(path: str) -> list[str]:
    return [part for part in str(path or "").replace("\\", "/").split("/") if part]


def _lower_set(values: list[str]) -> set[str]:
    return {str(value).strip().lower() for value in values if str(value).strip()}


def _folder_kind(parts: list[str], rules: dict[str, Any]) -> str:
    folders = rules.get("folders") or {}
    lowered = [part.lower() for part in parts[:-1]]
    for kind in ("code", "assets", "docs", "tests", "extra"):
        allowed = _lower_set(folders.get(kind) or [])
        if any(part in allowed for part in lowered):
            return "test" if kind == "tests" else kind
    return ""


def file_kind(path: str, rules: dict[str, Any] | None = None) -> str:
    suffix = Path(path).suffix.lower()
    kind = _folder_kind(_parts(path), rules or DEFAULT_RULES)
    if kind:
        return kind
    if suffix in CODE_EXTS:
        return "code"
    if suffix in ASSET_EXTS:
        return "asset"
    if suffix in DOC_EXTS:
        return "doc"
    if suffix in CONFIG_EXTS or Path(path).name.lower() in {"dockerfile", "makefile"}:
        return "config"
    return "other"


def _is_forbidden(parts: list[str], rules: dict[str, Any]) -> bool:
    forbidden = _lower_set((rules.get("folders") or {}).get("forbidden") or [])
    return any(part.lower() in forbidden for part in parts)


def _is_allowed(parts: list[str], rules: dict[str, Any]) -> bool:
    if len(parts) <= 1:
        return True
    folders = rules.get("folders") or {}
    allowed: set[str] = set()
    for key in ("code", "assets", "docs", "tests", "extra"):
        allowed |= _lower_set(folders.get(key) or [])
    return any(part.lower() in allowed for part in parts[:-1])


def junk_reasons(path: str, size: int = 0) -> list[str]:
    """Return stable reason codes for a suspicious file."""
    name = Path(path).name
    lowered = name.lower()
    suffix = Path(name).suffix.lower()
    stem = Path(name).stem.lower()
    reasons: list[str] = []
    if lowered in SYSTEM_NAMES:
        reasons.append("system")
    if suffix in JUNK_SUFFIXES or name.endswith("~"):
        reasons.append("backup")
    if suffix in LOG_SUFFIXES:
        reasons.append("log")
    if suffix in DATABASE_SUFFIXES:
        reasons.append("database")
    if COPY_RE.search(stem) or COPY_RE.search(name):
        reasons.append("copy")
    if lowered in SECRET_NAMES or suffix in SECRET_SUFFIXES:
        reasons.append("secret")
    if suffix in UNEXPECTED_BINARY_EXTS:
        reasons.append("unexpected_binary")
    if size == 0 and lowered not in {".gitkeep", ".keep", "__init__.py", "py.typed"}:
        reasons.append("empty")
    return list(dict.fromkeys(reasons))


def _match_path(path: str, pattern: str) -> bool:
    value = str(path or "").replace("\\", "/").strip().lstrip("./")
    raw = str(pattern or "").replace("\\", "/").strip().lstrip("./")
    if not value or not raw:
        return False
    if raw in {"*", "**"}:
        return True
    if raw.endswith("/"):
        base = raw.rstrip("/")
        return value == base or value.startswith(base + "/")
    if any(char in raw for char in "*?["):
        return fnmatch.fnmatch(value, raw)
    if "." in Path(raw).name:
        return value == raw
    return value == raw or value.startswith(raw.rstrip("/") + "/")


def boundary_state(path: str, task: Any | None) -> str:
    if task is None:
        return "unscoped"
    forbidden = [str(item) for item in (getattr(task, "forbidden_paths", None) or []) if str(item).strip()]
    allowed = [str(item) for item in (getattr(task, "allowed_paths", None) or []) if str(item).strip()]
    if any(_match_path(path, item) for item in forbidden):
        return "forbidden"
    if allowed and not any(_match_path(path, item) for item in allowed):
        return "outside"
    return "allowed"


def _naming_issue(path: str, rules: dict[str, Any]) -> str:
    parts = _parts(path)
    if not parts:
        return ""
    name = parts[-1]
    suffix = Path(name).suffix.lower()
    stem = Path(name).stem
    lowered_parts = [part.lower() for part in parts[:-1]]
    naming = rules.get("naming") or {}
    if "components" in lowered_parts and suffix in {".tsx", ".jsx", ".vue", ".svelte"}:
        style = str(naming.get("components") or "PascalCase")
        if style == "PascalCase" and not PASCAL_RE.match(stem):
            return "components must use PascalCase"
    if "assets" in lowered_parts or suffix in ASSET_EXTS:
        style = str(naming.get("assets") or "snake_case")
        if style == "snake_case" and not SNAKE_RE.match(stem):
            return "assets must use snake_case"
    if "docs" in lowered_parts and suffix in DOC_EXTS:
        style = str(naming.get("docs") or "kebab-case")
        if style == "kebab-case" and not (KEBAB_RE.match(stem) or UPPER_RE.match(stem)):
            return "docs must use kebab-case"
    return ""


def _hash_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _file_hash(root: Path, relative: str) -> str:
    try:
        path = root / relative
        if not path.is_file() or path.stat().st_size > MAX_HASH_BYTES:
            return ""
        return _hash_file(path)
    except OSError:
        return ""


def _existing_paths(root: Path) -> dict[str, int]:
    rows: dict[str, int] = {}
    count = 0
    for current, dirs, files in os.walk(root):
        dirs[:] = [name for name in dirs if name not in IGNORED_DIRS]
        base = Path(current)
        for name in files:
            path = base / name
            try:
                relative = path.relative_to(root).as_posix()
                rows[relative] = path.stat().st_size
            except (OSError, ValueError):
                continue
            count += 1
            if count >= MAX_SCAN_FILES:
                return rows
    return rows


def _duplicate_map(root: Path, paths: list[str]) -> dict[str, list[str]]:
    by_size: dict[int, list[str]] = defaultdict(list)
    for relative in paths:
        try:
            size = (root / relative).stat().st_size
        except OSError:
            continue
        if 0 < size <= MAX_HASH_BYTES:
            by_size[size].append(relative)
    groups: dict[str, list[str]] = {}
    for size, rows in by_size.items():
        if len(rows) < 2:
            continue
        by_hash: dict[str, list[str]] = defaultdict(list)
        for relative in rows:
            digest = _file_hash(root, relative)
            if digest:
                by_hash[digest].append(relative)
        for digest, members in by_hash.items():
            if len(members) > 1:
                groups[digest] = sorted(members)
    return groups


def build_run_report(
    hub: Path,
    task: Any | None,
    run: dict[str, Any],
    changes: list[dict[str, Any]] | None = None,
    source_root: Path | None = None,
) -> dict[str, Any]:
    root = hub.parent
    rules = load_rules(root)
    rows = list(changes if changes is not None else (run.get("changes") or []))
    worktree = str(run.get("worktree_path") or "")
    scan_root = source_root or (Path(worktree) if worktree and Path(worktree).is_dir() else root)
    budgets = rules.get("budgets") or {}
    max_files = int(budgets.get("maxFiles") or 40)
    max_lines = int(budgets.get("maxLines") or 2000)
    max_binary_mb = int(budgets.get("maxBinaryMb") or 25)

    task_text = ""
    if task is not None:
        task_text = " ".join(
            [
                str(getattr(task, "title", "") or ""),
                str(getattr(task, "goal", "") or ""),
                " ".join(str(item) for item in getattr(task, "constraints", None) or []),
                " ".join(
                    str(getattr(item, "text", "") or "")
                    for item in getattr(task, "criteria", None) or []
                ),
            ]
        ).lower()
    removal_words = (
        "delete",
        "remove",
        "cleanup",
        "clean up",
        "refactor",
        "rename",
        "удал",
        "убрать",
        "уборк",
        "рефактор",
        "переимен",
        "чистк",
    )
    allows_removal = any(word in task_text for word in removal_words)
    unity_project = False
    try:
        from .domain.enums import Engine
        from .storage.projects import load_project

        unity_project = load_project(hub).engine == Engine.unity
    except (OSError, ValueError):
        unity_project = False
    change_paths = [str(row.get("path") or "") for row in rows if row.get("path")]
    duplicate_groups = _duplicate_map(scan_root, change_paths)
    duplicate_of: dict[str, str] = {}
    for members in duplicate_groups.values():
        for member in members[1:]:
            duplicate_of[member] = members[0]

    files: list[dict[str, Any]] = []
    violations: list[dict[str, Any]] = []
    totals = {
        "files": 0,
        "junk": 0,
        "empty": 0,
        "duplicates": 0,
        "naming": 0,
        "boundaries": 0,
        "structure": 0,
        "binary": 0,
        "dependencies": 0,
    }
    additions = 0
    deletions = 0
    binary_bytes = 0
    for row in rows[:MAX_REPORT_FILES]:
        path = str(row.get("path") or "").replace("\\", "/")
        if not path:
            continue
        totals["files"] += 1
        parts = _parts(path)
        kind = file_kind(path, rules)
        reasons = junk_reasons(path, int(row.get("size") or 0))
        boundary = boundary_state(path, task)
        location = "forbidden" if _is_forbidden(parts, rules) else ("allowed" if _is_allowed(parts, rules) else "unlisted")
        naming = _naming_issue(path, rules)
        duplicate = duplicate_of.get(path, "")
        addition = int(row.get("additions") or 0)
        deletion = int(row.get("deletions") or 0)
        additions += addition
        deletions += deletion
        if bool(row.get("binary")):
            binary_bytes += int(row.get("size") or 0)
        entry_violations: list[dict[str, Any]] = []
        if location == "forbidden":
            entry_violations.append({"kind": "forbidden_folder", "severity": "blocked", "message": "file is inside a generated or forbidden folder"})
        elif location == "unlisted":
            entry_violations.append({"kind": "unlisted_folder", "severity": "attention", "message": "folder is not described by project.rules.json"})
        if boundary == "forbidden":
            entry_violations.append({"kind": "forbidden_boundary", "severity": "blocked", "message": "file is inside a forbidden task boundary"})
        elif boundary == "outside":
            entry_violations.append({"kind": "outside_boundary", "severity": "attention", "message": "file is outside the task's allowed paths"})
        for reason in reasons:
            severity = "attention"
            label = {
                "system": "system file",
                "backup": "backup or temporary file",
                "log": "log or dump",
                "database": "local database file",
                "copy": "copy-style filename",
                "secret": "possible secret",
                "unexpected_binary": "unexpected binary",
                "empty": "empty file",
            }.get(reason, reason)
            entry_violations.append({"kind": f"junk_{reason}", "severity": severity, "message": label})
        if naming:
            entry_violations.append({"kind": "naming", "severity": "attention", "message": naming})
        if duplicate:
            entry_violations.append({"kind": "duplicate", "severity": "attention", "message": f"duplicate of {duplicate}"})
        if unity_project and path.startswith("Assets/"):
            if path.endswith(".meta"):
                asset_path = path[:-5]
                if row.get("status") == "deleted" and (scan_root / asset_path).is_file():
                    entry_violations.append(
                        {
                            "kind": "unity_meta_orphan",
                            "severity": "attention",
                            "message": "the .meta file was deleted but the asset still exists",
                        }
                    )
            elif row.get("status") != "deleted" and not (scan_root / f"{path}.meta").is_file():
                entry_violations.append(
                    {
                        "kind": "unity_meta_missing",
                        "severity": "attention",
                        "message": "the Unity asset has no .meta file",
                    }
                )
        if row.get("status") == "deleted" and not allows_removal:
            entry_violations.append(
                {
                    "kind": "unrequested_deletion",
                    "severity": "attention",
                    "message": "the task does not mention deleting a file",
                }
            )
        if Path(path).name.lower() in DEPENDENCY_FILES and row.get("status") != "deleted":
            entry_violations.append(
                {
                    "kind": "dependency_change",
                    "severity": "attention",
                    "message": "dependency manifest changed; confirm every new package",
                }
            )
            totals["dependencies"] += 1
        if reasons:
            totals["junk"] += 1
        if "empty" in reasons:
            totals["empty"] += 1
        if duplicate:
            totals["duplicates"] += 1
        if naming:
            totals["naming"] += 1
        if boundary in {"forbidden", "outside"}:
            totals["boundaries"] += 1
        if location == "unlisted":
            totals["structure"] += 1
        if "unexpected_binary" in reasons:
            totals["binary"] += 1
        severity = "blocked" if any(item["severity"] == "blocked" for item in entry_violations) else ("attention" if entry_violations else "ok")
        files.append(
            {
                "path": path,
                "status": str(row.get("status") or "modified"),
                "kind": kind,
                "size": int(row.get("size") or 0),
                "previous_size": int(row.get("previous_size") or 0),
                "additions": addition,
                "deletions": deletion,
                "binary": bool(row.get("binary")),
                "boundary": boundary,
                "location": location,
                "severity": severity,
                "reasons": reasons,
                "naming": naming,
                "duplicate_of": duplicate,
                "violations": entry_violations,
            }
        )
        for violation in entry_violations:
            violations.append({"path": path, **violation})

    line_count = additions + deletions
    budget_exceeded = len(rows) > max_files or line_count > max_lines
    if len(rows) > max_files:
        violations.append(
            {
                "path": "",
                "kind": "budget_files",
                "severity": "attention",
                "message": f"{len(rows)} changed files is above the budget of {max_files}",
            }
        )
    if line_count > max_lines:
        violations.append(
            {
                "path": "",
                "kind": "budget_lines",
                "severity": "attention",
                "message": f"{line_count} changed lines is above the budget of {max_lines}",
            }
        )
    if binary_bytes > max_binary_mb * 1024 * 1024:
        violations.append(
            {
                "path": "",
                "kind": "budget_binary",
                "severity": "attention",
                "message": f"{round(binary_bytes / 1024 / 1024, 1)} MB of binaries is above the budget of {max_binary_mb} MB",
            }
        )
        budget_exceeded = True
    if len(rows) > max_files * 2 or line_count > max_lines * 2:
        violations.append(
            {
                "path": "",
                "kind": "split_task",
                "severity": "attention",
                "message": "the diff is much larger than the budget; split the task before reviewing",
            }
        )

    try:
        from . import architecture

        arch = architecture.check(root)
        changed_paths = {row["path"] for row in files}
        for violation in arch.get("violations") or []:
            if violation.get("path") not in changed_paths:
                continue
            entry = next(
                (row for row in files if row["path"] == violation["path"]), None
            )
            if entry is None:
                continue
            message = (
                f"{violation['source_layer']} -> {violation['target_layer']}: "
                f"{violation.get('reason') or 'forbidden import'}"
            )
            item = {
                "kind": "architecture",
                "severity": "attention",
                "message": message,
            }
            entry["violations"].append(item)
            if entry["severity"] == "ok":
                entry["severity"] = "attention"
            violations.append({"path": entry["path"], **item})
    except (OSError, ValueError):
        pass

    blocked = [item for item in violations if item["severity"] == "blocked"]
    attention = [item for item in violations if item["severity"] == "attention"]
    status = "blocked" if blocked else ("attention" if attention else "ok")
    return {
        "version": 1,
        "generated_at": _now(),
        "task_id": str(getattr(task, "id", "") or ""),
        "run_id": str(run.get("id") or ""),
        "rules_path": RULES_FILE,
        "rules_exists": rules_path(root).is_file(),
        "enabled": bool(rules.get("enabled", True)),
        "status": status,
        "summary": {
            **totals,
            "blocked": len(blocked),
            "attention": len(attention),
            "budget_exceeded": budget_exceeded,
        },
        "budget": {
            "files": len(rows),
            "max_files": max_files,
            "lines": line_count,
            "max_lines": max_lines,
            "binary_mb": round(binary_bytes / 1024 / 1024, 2),
            "max_binary_mb": max_binary_mb,
            "exceeded": budget_exceeded,
        },
        "duplicates": [
            {"hash": digest, "paths": members}
            for digest, members in list(duplicate_groups.items())[:MAX_DUPLICATE_GROUPS]
        ],
        "files": files,
        "violations": violations[:MAX_REPORT_FILES],
    }


def _scan_text_files(root: Path) -> tuple[dict[str, str], set[str], bool]:
    texts: dict[str, str] = {}
    tokens: set[str] = set()
    truncated = False
    count = 0
    for current, dirs, files in os.walk(root):
        dirs[:] = [name for name in dirs if name not in IGNORED_DIRS]
        base = Path(current)
        for name in files:
            path = base / name
            suffix = path.suffix.lower()
            if suffix not in CODE_EXTS and suffix not in DOC_EXTS and suffix not in CONFIG_EXTS:
                continue
            try:
                if path.stat().st_size > 2 * 1024 * 1024:
                    continue
                text = path.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            relative = path.relative_to(root).as_posix()
            texts[relative] = text
            tokens.update(re.findall(r"[A-Za-z_$][A-Za-z0-9_$.-]{1,120}", text))
            count += 1
            if count >= 5000:
                truncated = True
                return texts, {token.lower() for token in tokens}, truncated
    return texts, {token.lower() for token in tokens}, truncated


def _possibly_unused(root: Path, files: dict[str, int], texts: dict[str, str], tokens: set[str]) -> list[str]:
    rows: list[str] = []
    skip_names = {name for name in ENTRY_NAMES}
    for relative in files:
        path = Path(relative)
        suffix = path.suffix.lower()
        if suffix not in CODE_EXTS:
            continue
        if any(str(relative).endswith(item) for item in SKIP_UNUSED_EXTS):
            continue
        stem = path.stem.lower()
        if stem in skip_names or stem.startswith("test_") or stem.endswith("_test") or stem.endswith(".test") or stem.endswith(".spec"):
            continue
        if "components" in [part.lower() for part in path.parts[:-1]]:
            # Components are rendered through JSX; a stem hit is enough.
            pass
        if stem and stem not in tokens:
            rows.append(relative)
        if len(rows) >= MAX_UNUSED:
            break
    return rows


def hygiene_scan(
    hub: Path,
    limit: int = MAX_SCAN_FILES,
    include_unused: bool = True,
) -> dict[str, Any]:
    root = hub.parent.resolve()
    rules = load_rules(root)
    files = _existing_paths(root)
    if len(files) > limit:
        files = dict(list(files.items())[:limit])
    paths = list(files)
    duplicate_groups = _duplicate_map(root, paths)
    duplicate_of: dict[str, str] = {}
    for members in duplicate_groups.values():
        for member in members[1:]:
            duplicate_of[member] = members[0]

    findings: list[dict[str, Any]] = []
    totals = {
        "files": len(paths),
        "junk": 0,
        "empty": 0,
        "duplicates": 0,
        "empty_dirs": 0,
        "naming": 0,
        "unmanaged_assets": 0,
        "possibly_unused": 0,
        "secrets": 0,
    }
    for relative, size in sorted(files.items()):
        reasons = junk_reasons(relative, size)
        location = "forbidden" if _is_forbidden(_parts(relative), rules) else "allowed"
        if location == "forbidden":
            continue
        naming = _naming_issue(relative, rules)
        for reason in reasons:
            totals["junk"] += 1
            if reason == "empty":
                totals["empty"] += 1
            if reason == "secret":
                totals["secrets"] += 1
            findings.append(
                {
                    "kind": f"junk_{reason}" if reason != "empty" else "empty",
                    "severity": "attention",
                    "path": relative,
                    "message": {
                        "system": "System file",
                        "backup": "Backup or temporary file",
                        "log": "Log or dump",
                        "database": "Local database file",
                        "copy": "Copy-style filename",
                        "secret": "Possible secret committed to the project",
                        "unexpected_binary": "Unexpected binary file",
                        "empty": "Empty file",
                    }.get(reason, reason),
                }
            )
        if naming:
            totals["naming"] += 1
            findings.append({"kind": "naming", "severity": "attention", "path": relative, "message": naming})
        if relative in duplicate_of:
            totals["duplicates"] += 1
            findings.append(
                {
                    "kind": "duplicate",
                    "severity": "attention",
                    "path": relative,
                    "message": f"Duplicate of {duplicate_of[relative]}",
                }
            )

    empty_dirs: list[str] = []
    for current, dirs, filenames in os.walk(root):
        dirs[:] = [name for name in dirs if name not in IGNORED_DIRS]
        if not dirs and not filenames:
            relative = Path(current).relative_to(root).as_posix()
            if relative == ".":
                continue
            empty_dirs.append(relative)
            if len(empty_dirs) >= MAX_EMPTY_DIRS:
                break
    totals["empty_dirs"] = len(empty_dirs)
    for relative in empty_dirs:
        findings.append({"kind": "empty_dir", "severity": "attention", "path": relative, "message": "Empty folder"})

    known_assets: set[str] = set()
    try:
        from .storage.assets import list_assets

        for asset in list_assets(hub):
            if asset.path:
                known_assets.add(asset.path.replace("\\", "/"))
            for version in asset.versions:
                if version.path:
                    known_assets.add(version.path.replace("\\", "/"))
    except (OSError, ValueError):
        pass
    assets_folders = _lower_set((rules.get("folders") or {}).get("assets") or [])
    unmanaged: list[str] = []
    for relative in paths:
        parts = _parts(relative)
        suffix = Path(relative).suffix.lower()
        if suffix not in ASSET_EXTS:
            continue
        if not any(part.lower() in assets_folders for part in parts[:-1]):
            continue
        if relative not in known_assets:
            unmanaged.append(relative)
            totals["unmanaged_assets"] += 1
            findings.append(
                {
                    "kind": "unmanaged_asset",
                    "severity": "attention",
                    "path": relative,
                    "message": "Asset has no passport in Kova",
                }
            )
            if len(unmanaged) >= 200:
                break

    possibly_unused: list[str] = []
    texts: dict[str, str] = {}
    if include_unused:
        texts, tokens, _truncated = _scan_text_files(root)
        possibly_unused = _possibly_unused(root, files, texts, tokens)
        totals["possibly_unused"] = len(possibly_unused)
        for relative in possibly_unused:
            findings.append(
                {
                    "kind": "possibly_unused",
                    "severity": "info",
                    "path": relative,
                    "message": "No reference found in project text files",
                }
            )

    blocked = [item for item in findings if item["severity"] == "blocked"]
    attention = [item for item in findings if item["severity"] == "attention"]
    status = "blocked" if blocked else ("attention" if attention else "ok")
    return {
        "version": 1,
        "generated_at": _now(),
        "status": status,
        "summary": {**totals, "blocked": len(blocked), "attention": len(attention)},
        "findings": findings[:1000],
        "duplicates": [
            {"hash": digest, "paths": members}
            for digest, members in list(duplicate_groups.items())[:MAX_DUPLICATE_GROUPS]
        ],
        "empty_dirs": empty_dirs,
        "unmanaged_assets": unmanaged,
        "possibly_unused": possibly_unused,
        "rules_path": RULES_FILE,
        "rules_exists": rules_path(root).is_file(),
    }


def prompt_context(hub: Path, task: Any) -> str:
    """Compact quality context injected into every agent prompt."""
    root = hub.parent
    rules = load_rules(root)
    if not rules.get("enabled", True):
        return ""
    folders = rules.get("folders") or {}
    budgets = rules.get("budgets") or {}
    lines = [
        "## Границы и правила проекта",
        f"Правила структуры: {RULES_FILE}",
        "Код: " + (", ".join(folders.get("code") or []) or "не задано"),
        "Ассеты: " + (", ".join(folders.get("assets") or []) or "не задано"),
        "Документы: " + (", ".join(folders.get("docs") or []) or "не задано"),
        "Тесты: " + (", ".join(folders.get("tests") or []) or "не задано"),
        "Запрещённые папки: " + (", ".join(folders.get("forbidden") or []) or "нет"),
        f"Бюджет изменения: до {budgets.get('maxFiles')} файлов и {budgets.get('maxLines')} строк.",
        "Не оставляй .bak, .orig, .tmp, логи, дампы, пустые файлы и копии с (1) в имени.",
    ]
    allowed = list(getattr(task, "allowed_paths", None) or [])
    forbidden = list(getattr(task, "forbidden_paths", None) or [])
    if allowed:
        lines.append("Разрешено менять только: " + ", ".join(allowed))
    if forbidden:
        lines.append("Запрещено менять: " + ", ".join(forbidden))
    if not allowed and not forbidden:
        lines.append("Границы задачи не заданы: не создавай файлы за пределами темы задачи.")
    return "\n".join(lines)


def trash_paths(hub: Path, paths: list[str]) -> dict[str, Any]:
    from .security.paths import resolve_inside
    from .security.trash import move_to_trash

    root = hub.parent.resolve()
    results: list[dict[str, Any]] = []
    for raw in paths:
        relative = str(raw or "").replace("\\", "/").strip().lstrip("/")
        if not relative:
            results.append({"path": raw, "ok": False, "error": "empty path"})
            continue
        try:
            target = resolve_inside(root, relative)
        except ValueError:
            results.append({"path": relative, "ok": False, "error": "outside project"})
            continue
        if any(part in {".git", ".hub"} for part in target.relative_to(root).parts):
            results.append({"path": relative, "ok": False, "error": "protected folder"})
            continue
        if target.is_dir():
            results.append({"path": relative, "ok": False, "error": "directories are not trashed automatically"})
            continue
        if not target.is_file():
            results.append({"path": relative, "ok": False, "error": "file not found"})
            continue
        outcome = move_to_trash(target)
        results.append({"path": relative, **outcome})
    moved = sum(1 for row in results if row.get("ok"))
    return {"moved": moved, "failed": len(results) - moved, "results": results}
