"""Content packs: optional, project-selected markdown knowledge.

A pack is not a plugin and cannot add a hard dependency to the core. It contains
skills, task templates, workflow recipes and checklists. The project chooses
which packs to enable in `.hub/project-profile.json`.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from . import project_profile
from .config import app_data_dir

PACK_MANIFEST = "pack.json"
MAX_FILE_CHARS = 120_000
MAX_CONTEXT_CHARS = 5_000
VALID_ENGINES = {"generic", "web", "godot", "unity", "unreal", "roblox", "blender", "rpgmaker"}


def builtin_root() -> Path:
    return Path(__file__).resolve().parent / "content_packs"


def user_root() -> Path:
    return app_data_dir() / "packs"


def _read_json(path: Path) -> dict[str, Any] | None:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return payload if isinstance(payload, dict) else None


def _pack_files(root: Path) -> dict[str, list[str]]:
    groups = {
        "skills": [],
        "tasks": [],
        "workflows": [],
        "checklists": [],
        "docs": [],
    }
    for folder in groups:
        directory = root / folder
        if not directory.is_dir():
            continue
        for path in sorted(directory.rglob("*.md")):
            try:
                groups[folder].append(path.relative_to(root).as_posix())
            except ValueError:
                continue
    return groups


def load_pack(root: Path) -> dict[str, Any] | None:
    manifest = _read_json(root / PACK_MANIFEST)
    if manifest is None:
        return None
    pack_id = str(manifest.get("id") or "").strip()
    name = str(manifest.get("name") or "").strip()
    if not pack_id or not name:
        return None
    engines = [
        str(item).strip().lower()
        for item in (manifest.get("engines") or ["generic"])
        if str(item).strip().lower() in VALID_ENGINES
    ]
    files = _pack_files(root)
    return {
        "id": pack_id,
        "name": name,
        "version": str(manifest.get("version") or "1.0.0"),
        "description": str(manifest.get("description") or "").strip(),
        "engines": engines or ["generic"],
        "tags": [str(item).strip() for item in (manifest.get("tags") or []) if str(item).strip()],
        "stacks": [str(item).strip() for item in (manifest.get("stacks") or []) if str(item).strip()],
        "boundaries": [str(item).strip() for item in (manifest.get("boundaries") or []) if str(item).strip()],
        "beta": bool(manifest.get("beta", False)),
        "hidden": bool(manifest.get("hidden", False)),
        "official": bool(manifest.get("official", True)),
        "path": str(root),
        "files": files,
        "readme": (root / "README.md").read_text(encoding="utf-8", errors="replace")[:MAX_FILE_CHARS]
        if (root / "README.md").is_file()
        else "",
    }


def _roots() -> list[Path]:
    rows: list[Path] = []
    for root in (builtin_root(), user_root()):
        if root.is_dir():
            rows.append(root)
    return rows


def discover_packs() -> dict[str, dict[str, Any]]:
    packs: dict[str, dict[str, Any]] = {}
    for root in _roots():
        for directory in sorted(root.iterdir()):
            if not directory.is_dir():
                continue
            pack = load_pack(directory)
            if pack is not None:
                packs[pack["id"]] = pack
    return packs


def list_packs(hub: Path, include_hidden: bool = False) -> list[dict[str, Any]]:
    profile = project_profile.load_profile(hub)
    enabled = set(profile.get("packs") or [])
    rows: list[dict[str, Any]] = []
    for pack in discover_packs().values():
        if pack.get("hidden") and not include_hidden:
            continue
        row = dict(pack)
        row.pop("readme", None)
        row["enabled"] = row["id"] in enabled
        rows.append(row)
    rows.sort(key=lambda item: (item["beta"], item["name"].lower()))
    return rows


def get_pack(pack_id: str) -> dict[str, Any] | None:
    return discover_packs().get(str(pack_id or "").strip())


def set_pack_enabled(hub: Path, pack_id: str, enabled: bool) -> dict[str, Any]:
    pack = get_pack(pack_id)
    if pack is None:
        raise FileNotFoundError(f"pack not found: {pack_id}")
    profile = project_profile.load_profile(hub)
    packs = [str(item) for item in (profile.get("packs") or []) if str(item) != pack["id"]]
    if enabled:
        packs.append(pack["id"])
    profile["packs"] = list(dict.fromkeys(packs))
    project_profile.save_profile(hub, profile)
    result = dict(pack)
    result.pop("readme", None)
    result["enabled"] = enabled
    return result


def pack_file(pack_id: str, relative: str) -> str:
    pack = get_pack(pack_id)
    if pack is None:
        raise FileNotFoundError(f"pack not found: {pack_id}")
    root = Path(pack["path"]).resolve()
    target = (root / relative).resolve()
    if root != target and root not in target.parents:
        raise ValueError("path outside the pack")
    if not target.is_file() or target.suffix.lower() != ".md":
        raise FileNotFoundError("pack file not found")
    return target.read_text(encoding="utf-8", errors="replace")[:MAX_FILE_CHARS]


def enabled_packs(hub: Path) -> list[dict[str, Any]]:
    return [row for row in list_packs(hub) if row.get("enabled")]


def context_text(hub: Path, max_chars: int = MAX_CONTEXT_CHARS) -> str:
    rows = enabled_packs(hub)
    if not rows:
        return ""
    lines = ["## Включённые контент-паки"]
    for row in rows:
        header = f"### {row['name']} ({row['id']})"
        if row.get("beta"):
            header += " · BETA"
        description = row.get("description") or ""
        block = header
        if description:
            block += f"\n{description}"
        skills = row.get("files", {}).get("skills") or []
        tasks = row.get("files", {}).get("tasks") or []
        workflows = row.get("files", {}).get("workflows") or []
        if skills or tasks or workflows:
            block += "\nФайлы пака (читай перед работой):"
            for item in [*skills, *tasks, *workflows][:12]:
                block += f"\n- {row['path']}/{item}"
        if len("\n\n".join(lines)) + len(block) > max_chars:
            break
        lines.append(block)
    return "\n\n".join(lines) if len(lines) > 1 else ""


def workflow_templates(hub: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for pack in enabled_packs(hub):
        for relative in pack.get("files", {}).get("workflows") or []:
            path = Path(pack["path"]) / relative
            try:
                text = path.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            rows.append(
                {
                    "pack_id": pack["id"],
                    "pack_name": pack["name"],
                    "engines": pack.get("engines") or ["generic"],
                    "boundaries": pack.get("boundaries") or [],
                    "path": relative,
                    "title": path.stem.replace("-", " ").replace("_", " ").title(),
                    "text": text[:MAX_FILE_CHARS],
                }
            )
    return rows


def task_templates(hub: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for pack in enabled_packs(hub):
        for relative in pack.get("files", {}).get("tasks") or []:
            path = Path(pack["path"]) / relative
            title = path.stem.replace("-", " ").replace("_", " ").title()
            try:
                text = path.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            rows.append(
                {
                    "pack_id": pack["id"],
                    "pack_name": pack["name"],
                    "engines": pack.get("engines") or ["generic"],
                    "boundaries": pack.get("boundaries") or [],
                    "path": relative,
                    "title": title,
                    "text": text[:MAX_FILE_CHARS],
                }
            )
    return rows
