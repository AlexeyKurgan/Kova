"""Lightweight code graph for reuse, cycles and component discovery.

The graph is intentionally heuristic. It is a navigation and review aid, not a
compiler. It scans JavaScript/TypeScript project files, resolves relative imports,
finds components and reports cycles and duplicate component names.
"""
from __future__ import annotations

import os
import re
from collections import defaultdict
from pathlib import Path
from typing import Any

IGNORED_DIRS = {
    ".git",
    ".hub",
    "node_modules",
    "dist",
    "build",
    "out",
    ".next",
    ".nuxt",
    ".svelte-kit",
    "coverage",
    "__pycache__",
    ".venv",
    "venv",
    "target",
}
JS_EXTS = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte"}
RESOLVE_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte"]
INDEX_NAMES = ["index", "index.ts", "index.tsx", "index.js", "index.jsx"]
MAX_FILES = 5000
MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_CYCLES = 50
MAX_CONTEXT_CHARS = 4000

IMPORT_RE = re.compile(
    r"""(?:^|\n)\s*(?:import\s+(?:[\s\S]*?)\s+from\s+|import\s*|export\s+(?:[\s\S]*?)\s+from\s+)["']([^"']+)["']"""
)
REQUIRE_RE = re.compile(r"""require\(\s*["']([^"']+)["']\s*\)""")
DYNAMIC_RE = re.compile(r"""import\(\s*["']([^"']+)["']\s*\)""")
EXPORT_DEFAULT_RE = re.compile(r"export\s+default\s+(?:function\s+|class\s+)?([A-Za-z_$][\w$]*)")
EXPORT_NAMED_RE = re.compile(r"export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)")
COMPONENT_NAME_RE = re.compile(r"^[A-Z][A-Za-z0-9]*$")
JSX_RE = re.compile(r"<[A-Z][A-Za-z0-9]*(?:\s|>|/)")


def _relative(path: Path, root: Path) -> str:
    return path.relative_to(root).as_posix()


def _scan(root: Path) -> list[Path]:
    rows: list[Path] = []
    count = 0
    for current, dirs, files in os.walk(root):
        dirs[:] = [name for name in dirs if name not in IGNORED_DIRS]
        base = Path(current)
        for name in files:
            path = base / name
            if path.suffix.lower() not in JS_EXTS:
                continue
            try:
                if path.stat().st_size > MAX_FILE_BYTES:
                    continue
            except OSError:
                continue
            rows.append(path)
            count += 1
            if count >= MAX_FILES:
                return rows
    return rows


def _resolve_import(root: Path, source: Path, spec: str) -> str:
    if not spec.startswith("."):
        if spec.startswith("@/"):
            candidate = root / "src" / spec[2:]
        else:
            return ""
    else:
        candidate = (source.parent / spec).resolve()
    if candidate.suffix.lower() in JS_EXTS and candidate.is_file():
        try:
            return candidate.relative_to(root).as_posix()
        except ValueError:
            return ""
    for ext in RESOLVE_EXTS:
        path = candidate.with_suffix(ext)
        if path.is_file():
            try:
                return path.relative_to(root).as_posix()
            except ValueError:
                return ""
    for index_name in INDEX_NAMES:
        path = candidate / index_name
        if path.is_file():
            try:
                return path.relative_to(root).as_posix()
            except ValueError:
                return ""
    return ""


def _imports(text: str) -> list[str]:
    rows = [match.group(1) for match in IMPORT_RE.finditer(text)]
    rows += [match.group(1) for match in REQUIRE_RE.finditer(text)]
    rows += [match.group(1) for match in DYNAMIC_RE.finditer(text)]
    return list(dict.fromkeys(rows))


def _exports(text: str) -> list[str]:
    rows = [match.group(1) for match in EXPORT_NAMED_RE.finditer(text)]
    default = EXPORT_DEFAULT_RE.search(text)
    if default:
        rows.insert(0, default.group(1))
    return list(dict.fromkeys(rows))


def _is_component(relative: str, stem: str, text: str) -> bool:
    if not COMPONENT_NAME_RE.match(stem):
        return False
    path = relative.lower()
    suffix = Path(relative).suffix.lower()
    if "/components/" in f"/{path}" or path.startswith("components/"):
        return True
    if suffix in {".tsx", ".jsx", ".vue", ".svelte"}:
        return True
    return bool(JSX_RE.search(text))


def scan_graph(root: Path) -> dict[str, Any]:
    root = root.resolve()
    nodes: dict[str, dict[str, Any]] = {}
    for path in _scan(root):
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        relative = _relative(path, root)
        imports = []
        unresolved = []
        for spec in _imports(text):
            target = _resolve_import(root, path, spec)
            if target:
                imports.append(target)
            elif spec.startswith("."):
                unresolved.append(spec)
        stem = path.stem
        nodes[relative] = {
            "path": relative,
            "name": stem,
            "dir": path.parent.relative_to(root).as_posix(),
            "ext": path.suffix.lower(),
            "lines": text.count("\n") + 1,
            "imports": list(dict.fromkeys(imports)),
            "unresolved": unresolved,
            "exports": _exports(text),
            "component": _is_component(relative, stem, text),
        }

    imported_by: dict[str, list[str]] = defaultdict(list)
    for relative, node in nodes.items():
        for target in node["imports"]:
            imported_by[target].append(relative)
    for relative, node in nodes.items():
        node["imported_by"] = sorted(imported_by.get(relative, []))

    cycles = _cycles(nodes)
    components = [
        {
            "path": relative,
            "name": node["name"],
            "exports": node["exports"],
            "used_by": node["imported_by"],
            "lines": node["lines"],
        }
        for relative, node in nodes.items()
        if node["component"]
    ]
    components.sort(key=lambda item: (-len(item["used_by"]), item["path"]))
    duplicate_names: dict[str, list[str]] = defaultdict(list)
    for component in components:
        duplicate_names[component["name"]].append(component["path"])
    duplicates = [
        {"name": name, "paths": paths}
        for name, paths in duplicate_names.items()
        if len(paths) > 1
    ]
    return {
        "root": str(root),
        "files": len(nodes),
        "edges": sum(len(node["imports"]) for node in nodes.values()),
        "components": components,
        "cycles": cycles,
        "duplicate_components": duplicates,
        "unresolved": [
            {"path": relative, "spec": spec}
            for relative, node in nodes.items()
            for spec in node["unresolved"]
        ][:200],
        "nodes": nodes,
    }


def _cycles(nodes: dict[str, dict[str, Any]]) -> list[list[str]]:
    cycles: list[list[str]] = []
    state: dict[str, int] = {}
    stack: list[str] = []

    def visit(node: str) -> None:
        if len(cycles) >= MAX_CYCLES:
            return
        state[node] = 1
        stack.append(node)
        for target in nodes.get(node, {}).get("imports", []):
            if target not in nodes:
                continue
            if state.get(target, 0) == 0:
                visit(target)
            elif state.get(target) == 1:
                try:
                    start = stack.index(target)
                except ValueError:
                    start = 0
                cycle = stack[start:] + [target]
                key = tuple(cycle)
                if not any(tuple(item) == key for item in cycles):
                    cycles.append(cycle)
        stack.pop()
        state[node] = 2

    for node in nodes:
        if state.get(node, 0) == 0:
            visit(node)
    return cycles


def summary(root: Path) -> dict[str, Any]:
    graph = scan_graph(root)
    graph.pop("nodes", None)
    return graph


def context_text(root: Path, max_chars: int = MAX_CONTEXT_CHARS) -> str:
    graph = scan_graph(root)
    if not graph["files"]:
        return ""
    lines = [
        "## Граф кода",
        f"Файлов: {graph['files']} · связей: {graph['edges']} · компонентов: {len(graph['components'])}",
    ]
    if graph["components"]:
        lines.append("Существующие компоненты (переиспользуй, не создавай дубли):")
        for component in graph["components"][:15]:
            usage = len(component["used_by"])
            lines.append(
                f"- {component['name']} — {component['path']} (использований: {usage})"
            )
    if graph["duplicate_components"]:
        lines.append("Компоненты с одинаковым именем:")
        for row in graph["duplicate_components"][:8]:
            lines.append(f"- {row['name']}: " + ", ".join(row["paths"]))
    if graph["cycles"]:
        lines.append("Циклические импорты:")
        for cycle in graph["cycles"][:8]:
            lines.append("- " + " -> ".join(cycle))
    text = "\n".join(lines)
    return text[:max_chars]
