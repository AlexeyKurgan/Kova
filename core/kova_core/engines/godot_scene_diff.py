"""Node-level diff between two Godot scenes."""
from __future__ import annotations

from typing import Any

from . import godot_scene


def _node_map(scene: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {str(node.get("path") or node.get("name")): node for node in scene.get("nodes") or []}


def diff_texts(before: str, after: str, path: str = "scene.tscn") -> dict[str, Any]:
    old = godot_scene.parse_text(before, path)
    new = godot_scene.parse_text(after, path)
    old_nodes = _node_map(old)
    new_nodes = _node_map(new)
    added = [new_nodes[key] for key in new_nodes if key not in old_nodes]
    removed = [old_nodes[key] for key in old_nodes if key not in new_nodes]
    changed: list[dict[str, Any]] = []
    for key in old_nodes:
        if key not in new_nodes:
            continue
        left = old_nodes[key]
        right = new_nodes[key]
        fields: list[dict[str, Any]] = []
        for field in ("type", "parent", "instance", "script"):
            if left.get(field) != right.get(field):
                fields.append({"field": field, "before": left.get(field), "after": right.get(field)})
        properties = []
        left_props = left.get("properties") or {}
        right_props = right.get("properties") or {}
        for name in sorted(set(left_props) | set(right_props)):
            if left_props.get(name) != right_props.get(name):
                properties.append(
                    {
                        "name": name,
                        "before": left_props.get(name),
                        "after": right_props.get(name),
                    }
                )
        if fields or properties:
            changed.append({"path": key, "fields": fields, "properties": properties})

    def connection_key(row: dict[str, Any]) -> tuple[str, str, str, str]:
        return (
            str(row.get("signal") or ""),
            str(row.get("from") or ""),
            str(row.get("to") or ""),
            str(row.get("method") or ""),
        )

    old_connections = {connection_key(row): row for row in old.get("connections") or []}
    new_connections = {connection_key(row): row for row in new.get("connections") or []}
    connections_added = [row for key, row in new_connections.items() if key not in old_connections]
    connections_removed = [row for key, row in old_connections.items() if key not in new_connections]

    old_resources = {str(row.get("path")) for row in old.get("ext_resources") or []}
    new_resources = {str(row.get("path")) for row in new.get("ext_resources") or []}
    return {
        "path": path,
        "nodes": {
            "added": added,
            "removed": removed,
            "changed": changed,
        },
        "connections": {
            "added": connections_added,
            "removed": connections_removed,
        },
        "resources": {
            "added": sorted(new_resources - old_resources),
            "removed": sorted(old_resources - new_resources),
        },
        "summary": {
            "added": len(added),
            "removed": len(removed),
            "changed": len(changed),
            "connections_added": len(connections_added),
            "connections_removed": len(connections_removed),
            "resources_added": len(new_resources - old_resources),
            "resources_removed": len(old_resources - new_resources),
        },
    }
