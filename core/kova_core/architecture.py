"""Project-defined architecture rules.

The project declares layers and forbidden import edges. Kova checks the code
graph against them and reports violations. Nothing is enforced unless the
project has an `.hub/architecture.json` file.
"""
from __future__ import annotations

import fnmatch
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import code_graph

FILE_NAME = "architecture.json"
VERSION = 1

DEFAULT_ARCHITECTURE: dict[str, Any] = {
    "version": VERSION,
    "layers": {},
    "forbidden": [],
    "ignore": ["**/*.test.*", "**/*.spec.*", "**/__tests__/**"],
    "updated_at": "",
}


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def path(hub: Path) -> Path:
    return hub / FILE_NAME


def _clean_list(value: Any) -> list[str]:
    return list(
        dict.fromkeys(
            str(item).strip().replace("\\", "/").lstrip("./")
            for item in (value or [])
            if str(item).strip()
        )
    )


def normalize(payload: dict[str, Any] | None) -> dict[str, Any]:
    data = dict(DEFAULT_ARCHITECTURE)
    if isinstance(payload, dict):
        data.update(payload)
    layers: dict[str, list[str]] = {}
    raw_layers = data.get("layers") or {}
    if isinstance(raw_layers, dict):
        for name, patterns in raw_layers.items():
            key = str(name or "").strip()
            if not key:
                continue
            cleaned = _clean_list(patterns)
            if cleaned:
                layers[key] = cleaned
    forbidden: list[dict[str, str]] = []
    for row in data.get("forbidden") or []:
        if not isinstance(row, dict):
            continue
        source = str(row.get("from") or "").strip()
        target = str(row.get("to") or "").strip()
        if not source or not target:
            continue
        forbidden.append(
            {
                "from": source,
                "to": target,
                "reason": str(row.get("reason") or "").strip()[:500],
            }
        )
    data["version"] = VERSION
    data["layers"] = layers
    data["forbidden"] = forbidden
    data["ignore"] = _clean_list(data.get("ignore"))
    data["updated_at"] = str(data.get("updated_at") or "")
    return data


def load(hub: Path) -> dict[str, Any]:
    target = path(hub)
    if not target.is_file():
        return normalize({})
    try:
        payload = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return normalize({})
    return normalize(payload if isinstance(payload, dict) else {})


def save(hub: Path, payload: dict[str, Any]) -> dict[str, Any]:
    data = normalize(payload)
    data["updated_at"] = _now()
    target = path(hub)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(target)
    return data


def _ignored(relative: str, patterns: list[str]) -> bool:
    return any(fnmatch.fnmatch(relative, pattern) for pattern in patterns)


def _layer_for(relative: str, layers: dict[str, list[str]]) -> str:
    best = ""
    best_length = -1
    for name, patterns in layers.items():
        for pattern in patterns:
            if any(char in pattern for char in "*?["):
                matched = fnmatch.fnmatch(relative, pattern)
            else:
                base = pattern.rstrip("/")
                matched = relative == base or relative.startswith(base + "/")
            if matched and len(pattern) > best_length:
                best = name
                best_length = len(pattern)
    return best


def _edge_matches(rule: dict[str, str], source: str, target: str) -> bool:
    left = rule.get("from", "")
    right = rule.get("to", "")
    return (left in {"*", source}) and (right in {"*", target})


def check(root: Path, config: dict[str, Any] | None = None) -> dict[str, Any]:
    hub = root / ".hub"
    rules = config or load(hub)
    graph = code_graph.scan_graph(root)
    layers = rules.get("layers") or {}
    ignore = rules.get("ignore") or []
    forbidden = rules.get("forbidden") or []
    violations: list[dict[str, Any]] = []
    if layers and forbidden:
        for relative, node in graph["nodes"].items():
            if _ignored(relative, ignore):
                continue
            source_layer = _layer_for(relative, layers)
            if not source_layer:
                continue
            for target in node["imports"]:
                if _ignored(target, ignore):
                    continue
                target_layer = _layer_for(target, layers)
                if not target_layer:
                    continue
                for rule in forbidden:
                    if _edge_matches(rule, source_layer, target_layer):
                        violations.append(
                            {
                                "path": relative,
                                "source_layer": source_layer,
                                "target": target,
                                "target_layer": target_layer,
                                "reason": rule.get("reason") or f"{source_layer} -> {target_layer} is forbidden",
                            }
                        )
                        break
    return {
        "enabled": bool(layers and forbidden),
        "layers": layers,
        "forbidden": forbidden,
        "violations": violations[:500],
        "count": len(violations),
        "files": graph["files"],
        "edges": graph["edges"],
        "checked_at": _now(),
    }


def context_text(hub: Path, max_chars: int = 2400) -> str:
    rules = load(hub)
    if not rules.get("layers") or not rules.get("forbidden"):
        return ""
    report = check(hub.parent, rules)
    lines = ["## Архитектурные правила"]
    for name, patterns in rules["layers"].items():
        lines.append(f"- {name}: {', '.join(patterns)}")
    lines.append("Запрещённые зависимости:")
    for rule in rules["forbidden"]:
        reason = f" — {rule['reason']}" if rule.get("reason") else ""
        lines.append(f"- {rule['from']} -> {rule['to']}{reason}")
    if report["violations"]:
        lines.append("Нарушения:")
        for violation in report["violations"][:10]:
            lines.append(
                f"- {violation['path']} -> {violation['target']} "
                f"({violation['source_layer']} -> {violation['target_layer']})"
            )
    return "\n".join(lines)[:max_chars]
