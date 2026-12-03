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
    "public_api": {},
    "ownership": {},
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
    public_api: dict[str, list[str]] = {}
    for prefix, patterns in (data.get("public_api") or {}).items():
        key = str(prefix or "").strip().replace("\\", "/").lstrip("./")
        cleaned = _clean_list(patterns)
        if key and cleaned:
            public_api[key] = cleaned
    ownership: dict[str, str] = {}
    for prefix, owner in (data.get("ownership") or {}).items():
        key = str(prefix or "").strip().replace("\\", "/").lstrip("./")
        name = str(owner or "").strip()
        if key and name:
            ownership[key] = name[:120]
    data["version"] = VERSION
    data["layers"] = layers
    data["forbidden"] = forbidden
    data["public_api"] = public_api
    data["ownership"] = ownership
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
    public_api = rules.get("public_api") or {}
    ownership = rules.get("ownership") or {}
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
                                "kind": "layer",
                                "path": relative,
                                "source_layer": source_layer,
                                "target": target,
                                "target_layer": target_layer,
                                "reason": rule.get("reason") or f"{source_layer} -> {target_layer} is forbidden",
                            }
                        )
                        break
    if layers and public_api:
        for relative, node in graph["nodes"].items():
            if _ignored(relative, ignore):
                continue
            source_layer = _layer_for(relative, layers)
            if not source_layer:
                continue
            for target in node["imports"]:
                if _ignored(target, ignore):
                    continue
                for prefix, patterns in public_api.items():
                    base = prefix.rstrip("/")
                    if target != base and not target.startswith(base + "/"):
                        continue
                    if any(fnmatch.fnmatch(target, pattern) for pattern in patterns):
                        continue
                    violations.append(
                        {
                            "kind": "public_api",
                            "path": relative,
                            "source_layer": source_layer,
                            "target": target,
                            "target_layer": _layer_for(target, layers) or "public_api",
                            "reason": f"{target} is outside the public API of {prefix}",
                        }
                    )
                    break
    unowned: list[str] = []
    if layers and ownership:
        for relative in graph["nodes"]:
            if _ignored(relative, ignore):
                continue
            if not _layer_for(relative, layers):
                continue
            if any(
                relative == prefix.rstrip("/")
                or relative.startswith(prefix.rstrip("/") + "/")
                for prefix in ownership
            ):
                continue
            unowned.append(relative)
    return {
        "enabled": bool(layers and (forbidden or public_api)),
        "layers": layers,
        "forbidden": forbidden,
        "public_api": public_api,
        "ownership": ownership,
        "unowned": unowned[:200],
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
    if rules.get("public_api"):
        lines.append("Публичные API:")
        for prefix, patterns in rules["public_api"].items():
            lines.append(f"- {prefix}: {', '.join(patterns)}")
    if report["violations"]:
        lines.append("Нарушения:")
        for violation in report["violations"][:10]:
            lines.append(
                f"- {violation['path']} -> {violation['target']} "
                f"({violation['source_layer']} -> {violation['target_layer']})"
            )
    if report.get("unowned"):
        lines.append("Файлы без владельца: " + ", ".join(report["unowned"][:10]))
    return "\n".join(lines)[:max_chars]
