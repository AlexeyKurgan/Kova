"""Small, dependency-free Godot 4 scene index.

Godot `.tscn` files are text. This parser extracts the scene tree, instanced
scenes, scripts, resources and signal connections so Kova can reason about a
scene instead of treating it as an opaque file.
"""
from __future__ import annotations

import re
from pathlib import Path
from typing import Any

IGNORED_DIRS = {".godot", ".hub", ".git", "node_modules", "__pycache__"}
SECTION_RE = re.compile(r"^\[([a-zA-Z_]+)(.*?)\]\s*$")
ATTR_RE = re.compile(r'([a-zA-Z0-9_:/]+)\s*=\s*("(?:[^"\\]|\\.)*"|[^\s\]]+)')
EXT_RE = re.compile(r'ExtResource\("([^"]+)"\)')
SUB_RE = re.compile(r'SubResource\("([^"]+)"\)')
MAX_SCENES = 2000
MAX_PROPS = 40


def _attrs(value: str) -> dict[str, str]:
    result: dict[str, str] = {}
    for match in ATTR_RE.finditer(value):
        raw = match.group(2)
        if raw.startswith('"') and raw.endswith('"'):
            raw = raw[1:-1].replace('\\"', '"').replace("\\n", "\n")
        result[match.group(1)] = raw
    return result


def _reference(value: str) -> dict[str, str]:
    ext = EXT_RE.search(value)
    if ext:
        return {"kind": "ext_resource", "id": ext.group(1)}
    sub = SUB_RE.search(value)
    if sub:
        return {"kind": "sub_resource", "id": sub.group(1)}
    return {}


def parse_text(text: str, relative: str = "scene.tscn") -> dict[str, Any]:
    scene: dict[str, Any] = {
        "path": relative,
        "format": 0,
        "nodes": [],
        "connections": [],
        "ext_resources": [],
        "sub_resources": [],
        "scripts": [],
        "instanced_scenes": [],
    }
    current_node: dict[str, Any] | None = None
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        section = SECTION_RE.match(line)
        if section:
            kind = section.group(1)
            attrs = _attrs(section.group(2))
            if kind == "gd_scene":
                try:
                    scene["format"] = int(attrs.get("format") or 0)
                except ValueError:
                    scene["format"] = 0
            elif kind == "ext_resource":
                row = {
                    "id": attrs.get("id", ""),
                    "type": attrs.get("type", ""),
                    "path": attrs.get("path", ""),
                    "uid": attrs.get("uid", ""),
                }
                scene["ext_resources"].append(row)
                if row["type"] == "Script":
                    scene["scripts"].append(row["path"])
                if row["type"] == "PackedScene":
                    scene["instanced_scenes"].append(row["path"])
            elif kind == "sub_resource":
                scene["sub_resources"].append(
                    {
                        "id": attrs.get("id", ""),
                        "type": attrs.get("type", ""),
                    }
                )
            elif kind == "node":
                parent = attrs.get("parent", "")
                name = attrs.get("name", "")
                node_path = name if not parent or parent == "." else f"{parent}/{name}"
                node: dict[str, Any] = {
                    "name": name,
                    "path": node_path,
                    "type": attrs.get("type", ""),
                    "parent": parent,
                    "instance": _reference(attrs.get("instance", "")),
                    "script": _reference(attrs.get("script", "")),
                    "groups": [],
                    "properties": {},
                }
                if attrs.get("groups"):
                    node["groups"] = [
                        item for item in attrs["groups"].split(",") if item.strip()
                    ]
                scene["nodes"].append(node)
                current_node = node
            elif kind == "connection":
                scene["connections"].append(
                    {
                        "signal": attrs.get("signal", ""),
                        "from": attrs.get("from", ""),
                        "to": attrs.get("to", ""),
                        "method": attrs.get("method", ""),
                        "flags": attrs.get("flags", ""),
                    }
                )
                current_node = None
            else:
                current_node = None
            continue
        if current_node is not None and "=" in line:
            key, value = line.split("=", 1)
            property_name = key.strip()
            if property_name == "script":
                current_node["script"] = _reference(value)
            if len(current_node["properties"]) < MAX_PROPS:
                current_node["properties"][property_name] = value.strip()[:300]
    return scene


def parse_scene(path: Path, root: Path | None = None) -> dict[str, Any]:
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        return {"path": str(path), "error": str(exc), "nodes": [], "connections": []}
    relative = (
        path.relative_to(root).as_posix() if root is not None and path.is_relative_to(root) else path.name
    )
    return parse_text(text, relative)


def index_project(root: Path) -> dict[str, Any]:
    scenes: list[dict[str, Any]] = []
    count = 0
    for path in sorted(root.rglob("*.tscn")):
        if any(part in IGNORED_DIRS for part in path.relative_to(root).parts):
            continue
        if path.stat().st_size > 4 * 1024 * 1024:
            continue
        scenes.append(parse_scene(path, root))
        count += 1
        if count >= MAX_SCENES:
            break
    scenes.sort(key=lambda row: str(row.get("path") or ""))
    return {
        "root": str(root),
        "scenes": scenes,
        "total": len(scenes),
        "truncated": count >= MAX_SCENES,
    }


def find_scene(root: Path, relative: str) -> dict[str, Any]:
    from ..security.paths import resolve_inside

    path = resolve_inside(root, relative)
    if path.suffix.lower() != ".tscn" or not path.is_file():
        raise FileNotFoundError("scene not found")
    return parse_scene(path, root)


def context_text(root: Path, max_chars: int = 3000) -> str:
    index = index_project(root)
    if not index["scenes"]:
        return ""
    lines = ["## Godot scenes"]
    for scene in index["scenes"][:20]:
        names = [
            f"{node['name']}:{node['type'] or 'Instance'}"
            for node in scene.get("nodes", [])[:8]
        ]
        line = f"- {scene['path']}: " + ", ".join(names)
        if len("\n".join(lines)) + len(line) > max_chars:
            break
        lines.append(line)
    return "\n".join(lines)
