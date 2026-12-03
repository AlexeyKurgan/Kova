"""Project health dashboard data.

Aggregates deterministic signals that already exist in Kova: hygiene, code graph,
tasks, runs, dependencies, tests and docs. No network calls and no AI guesses.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import (
    architecture,
    code_graph,
    dependency_policy,
    pack_library,
    project_profile,
    quality_gate,
)
from .domain.enums import TaskStatus
from .storage.tasks import list_tasks

DEPENDENCY_MANIFESTS = {
    "package.json",
    "requirements.txt",
    "pyproject.toml",
    "poetry.lock",
    "cargo.toml",
    "go.mod",
    "composer.json",
    "gemfile",
}
LOCKFILES = {
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "poetry.lock",
    "cargo.lock",
    "go.sum",
    "composer.lock",
    "gemfile.lock",
}
DOC_NAMES = {"readme.md", "user_guide.md", "contributing.md", "architecture.md"}


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _status(*values: str) -> str:
    if "blocked" in values:
        return "blocked"
    if "attention" in values:
        return "attention"
    return "ok"


def _dependency_health(root: Path) -> dict[str, Any]:
    if (root / "package.json").is_file():
        report = dependency_policy.analyze(root)
        return {
            "status": report["status"],
            "manifests": ["package.json"],
            "lockfiles": [report["lockfile"]] if report.get("lockfile") else [],
            "missing_lockfile": report["missing_lockfile"],
            "package": report["counts"],
            "risk_count": report["risk_count"],
            "audit": "not run",
        }
    manifests = [
        path.name
        for path in root.iterdir()
        if path.is_file() and path.name.lower() in DEPENDENCY_MANIFESTS
    ] if root.is_dir() else []
    locks = [
        path.name
        for path in root.iterdir()
        if path.is_file() and path.name.lower() in LOCKFILES
    ] if root.is_dir() else []
    dependencies: dict[str, Any] = {}
    package = root / "package.json"
    if package.is_file():
        try:
            payload = json.loads(package.read_text(encoding="utf-8"))
            dependencies = payload.get("dependencies") or {}
            dev = payload.get("devDependencies") or {}
            dependencies = {
                "count": len(dependencies),
                "dev_count": len(dev),
                "names": sorted(dependencies)[:20],
            }
        except (OSError, ValueError):
            dependencies = {"error": "package.json is not valid JSON"}
    missing_lock = bool(manifests) and not locks
    status = "attention" if missing_lock else "ok"
    return {
        "status": status,
        "manifests": manifests,
        "lockfiles": locks,
        "missing_lockfile": missing_lock,
        "package": dependencies,
        "audit": "not run (network)",
    }


def _test_health(root: Path, profile: dict[str, Any]) -> dict[str, Any]:
    validation = profile.get("validation") or {}
    commands = {key: value for key, value in validation.items() if "test" in key.lower()}
    test_files = 0
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        if any(part in {".git", ".hub", "node_modules", "dist", "build"} for part in path.parts):
            continue
        name = path.name.lower()
        if (
            name.startswith("test_")
            or name.endswith("_test.py")
            or ".test." in name
            or ".spec." in name
        ):
            test_files += 1
            if test_files >= 200:
                break
    status = "ok" if commands or test_files else "attention"
    return {
        "status": status,
        "commands": commands,
        "test_files": test_files,
    }


def _docs_health(root: Path) -> dict[str, Any]:
    docs = [
        path.name
        for path in root.iterdir()
        if path.is_file() and path.name.lower() in DOC_NAMES
    ] if root.is_dir() else []
    docs_dir = root / "docs"
    doc_count = len(list(docs_dir.rglob("*.md"))) if docs_dir.is_dir() else 0
    status = "ok" if docs else "attention"
    return {"status": status, "root_docs": docs, "docs_count": doc_count}


def build_health(hub: Path, include_unused: bool = False) -> dict[str, Any]:
    root = hub.parent
    profile = project_profile.load_profile(hub)
    hygiene = quality_gate.hygiene_scan(hub, include_unused=include_unused)
    graph = code_graph.summary(root)
    arch = architecture.check(root)
    dependencies = _dependency_health(root)
    tests = _test_health(root, profile)
    docs = _docs_health(root)

    tasks = list_tasks(hub)
    open_tasks = [task for task in tasks if task.status in {
        TaskStatus.draft,
        TaskStatus.ready,
        TaskStatus.working,
        TaskStatus.review,
    }]
    review_tasks = [task for task in tasks if task.status == TaskStatus.review]
    from .agents.runner import list_runs

    runs = list_runs(hub, limit=20)
    failed = [run for run in runs if str(run.get("status")) in {"failed", "interrupted"}]

    structure = {
        "status": hygiene.get("status", "ok"),
        "junk": hygiene["summary"].get("junk", 0),
        "duplicates": hygiene["summary"].get("duplicates", 0),
        "empty_dirs": hygiene["summary"].get("empty_dirs", 0),
        "empty_files": hygiene["summary"].get("empty", 0),
        "naming": hygiene["summary"].get("naming", 0),
        "unmanaged_assets": hygiene["summary"].get("unmanaged_assets", 0),
        "secrets": hygiene["summary"].get("secrets", 0),
    }
    code = {
        "status": "attention"
        if graph["cycles"] or graph["duplicate_components"] or arch["violations"]
        else "ok",
        "files": graph["files"],
        "edges": graph["edges"],
        "components": len(graph["components"]),
        "duplicate_components": len(graph["duplicate_components"]),
        "cycles": len(graph["cycles"]),
        "architecture_violations": len(arch["violations"]),
    }
    workflow = {
        "status": "attention" if failed or review_tasks else "ok",
        "open_tasks": len(open_tasks),
        "review_tasks": len(review_tasks),
        "failed_runs": len(failed),
    }
    overall = _status(
        structure["status"],
        code["status"],
        workflow["status"],
        dependencies["status"],
        tests["status"],
        docs["status"],
        "blocked" if structure["secrets"] else "ok",
    )
    categories = {
        "structure": structure,
        "code": code,
        "workflow": workflow,
        "dependencies": dependencies,
        "tests": tests,
        "docs": docs,
    }
    actions: list[dict[str, Any]] = []
    if structure["secrets"]:
        actions.append({"code": "secrets", "count": structure["secrets"]})
    if structure["junk"]:
        actions.append({"code": "junk", "count": structure["junk"]})
    if structure["duplicates"]:
        actions.append({"code": "duplicates", "count": structure["duplicates"]})
    if structure["empty_dirs"]:
        actions.append({"code": "empty_dirs", "count": structure["empty_dirs"]})
    if structure["unmanaged_assets"]:
        actions.append({"code": "unmanaged_assets", "count": structure["unmanaged_assets"]})
    if code["duplicate_components"]:
        actions.append({"code": "duplicate_components", "count": code["duplicate_components"]})
    if code["cycles"]:
        actions.append({"code": "cycles", "count": code["cycles"]})
    if code["architecture_violations"]:
        actions.append(
            {"code": "architecture", "count": code["architecture_violations"]}
        )
    if dependencies["missing_lockfile"]:
        actions.append({"code": "lockfile", "count": 0})
    if dependencies.get("risk_count"):
        actions.append({"code": "dependency_risks", "count": dependencies["risk_count"]})
    if tests["status"] != "ok":
        actions.append({"code": "tests", "count": 0})
    if docs["status"] != "ok":
        actions.append({"code": "docs", "count": 0})
    if review_tasks:
        actions.append({"code": "review", "count": len(review_tasks)})
    if failed:
        actions.append({"code": "failed_runs", "count": len(failed)})
    enabled = pack_library.enabled_packs(hub)
    return {
        "generated_at": _now(),
        "status": overall,
        "project": {
            "name": profile.get("summary") or root.name,
            "kind": profile.get("kind") or "other",
            "packs": [row["id"] for row in enabled],
        },
        "categories": categories,
        "next_actions": actions[:10],
        "score": _score(categories),
    }


def _score(categories: dict[str, dict[str, Any]]) -> int:
    total = 0
    for category in categories.values():
        status = category.get("status")
        if status == "ok":
            total += 100
        elif status == "attention":
            total += 60
        else:
            total += 20
    return round(total / max(1, len(categories)))
