"""Offline dependency policy for JavaScript/TypeScript projects.

Reads package.json and installed package metadata. It does not install anything
and does not call the network unless the explicit audit endpoint is used.
"""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path
from typing import Any

from . import code_graph

MANIFEST = "package.json"
LOCKFILES = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb"]
SAFE_LICENSES = {
    "MIT",
    "ISC",
    "Apache-2.0",
    "BSD-2-Clause",
    "BSD-3-Clause",
    "0BSD",
    "Unlicense",
    "CC0-1.0",
}
COPYLEFT = {"GPL-2.0", "GPL-3.0", "AGPL-3.0", "LGPL-2.1", "LGPL-3.0", "MPL-2.0"}


def _read_json(path: Path) -> dict[str, Any] | None:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return payload if isinstance(payload, dict) else None


def _license_status(license_value: str) -> str:
    value = str(license_value or "").strip()
    if not value:
        return "unknown"
    if value in SAFE_LICENSES:
        return "ok"
    if value in COPYLEFT:
        return "attention"
    return "review"


def _dir_size(path: Path, limit: int = 5000) -> int:
    total = 0
    count = 0
    for current, dirs, files in os.walk(path):
        dirs[:] = [name for name in dirs if name != "node_modules"]
        for name in files:
            try:
                total += (Path(current) / name).stat().st_size
            except OSError:
                continue
            count += 1
            if count >= limit:
                return total
    return total


def _package_meta(root: Path, name: str) -> dict[str, Any]:
    package_dir = root / "node_modules" / name
    path = package_dir / "package.json"
    payload = _read_json(path) if path.is_file() else None
    if payload is None:
        return {"installed": False, "version": "", "license": "", "size_bytes": 0}
    license_value = payload.get("license")
    if isinstance(license_value, dict):
        license_value = license_value.get("type") or ""
    return {
        "installed": True,
        "version": str(payload.get("version") or ""),
        "license": str(license_value or ""),
        "size_bytes": _dir_size(package_dir) if package_dir.is_dir() else 0,
    }


def _imported(imports: set[str], name: str) -> bool:
    return any(spec == name or spec.startswith(name + "/") for spec in imports)


def analyze(root: Path) -> dict[str, Any]:
    manifest = _read_json(root / MANIFEST)
    if manifest is None:
        return {
            "enabled": False,
            "status": "ok",
            "reason": "package.json not found",
            "dependencies": [],
            "missing_lockfile": False,
            "lockfile": "",
        }
    locks = [name for name in LOCKFILES if (root / name).is_file()]
    graph = code_graph.scan_graph(root)
    imports: set[str] = set()
    for node in graph["nodes"].values():
        for target in node["imports"]:
            imports.add(target)
        # Raw import specs are not preserved for external packages, so scan source
        # text for the package name as a bounded heuristic.
    source_text = ""
    for relative, node in list(graph["nodes"].items())[:2000]:
        path = root / relative
        try:
            source_text += path.read_text(encoding="utf-8", errors="replace")[:5000]
        except OSError:
            continue
    rows: list[dict[str, Any]] = []
    risks: list[dict[str, str]] = []
    production = manifest.get("dependencies") or {}
    dev = manifest.get("devDependencies") or {}
    for name, version in production.items():
        meta = _package_meta(root, str(name))
        license_status = _license_status(meta.get("license", ""))
        used = str(name) in source_text
        row = {
            "name": str(name),
            "declared": str(version),
            "installed": meta["installed"],
            "version": meta["version"],
            "license": meta["license"],
            "license_status": license_status,
            "dev": False,
            "used": used,
            "size_bytes": int(meta.get("size_bytes") or 0),
        }
        rows.append(row)
        if license_status in {"attention", "unknown", "review"}:
            risks.append(
                {
                    "kind": "license",
                    "name": str(name),
                    "message": f"license {meta.get('license') or 'unknown'} requires review",
                }
            )
        if not used:
            risks.append(
                {
                    "kind": "unused",
                    "name": str(name),
                    "message": "declared in dependencies but not found in source imports",
                }
            )
    for name, version in dev.items():
        meta = _package_meta(root, str(name))
        rows.append(
            {
                "name": str(name),
                "declared": str(version),
                "installed": meta["installed"],
                "version": meta["version"],
                "license": meta["license"],
                "license_status": _license_status(meta.get("license", "")),
                "dev": True,
                "used": None,
                "size_bytes": int(meta.get("size_bytes") or 0),
            }
        )
    missing_lock = not locks
    if missing_lock:
        risks.append(
            {
                "kind": "lockfile",
                "name": "",
                "message": "no lockfile: dependency resolution is not reproducible",
            }
        )
    status = "attention" if risks else "ok"
    return {
        "enabled": True,
        "status": status,
        "manifest": str(root / MANIFEST),
        "lockfile": locks[0] if locks else "",
        "missing_lockfile": missing_lock,
        "counts": {
            "production": len(production),
            "dev": len(dev),
            "installed": len([row for row in rows if row["installed"]]),
            "total_size_mb": round(
                sum(int(row.get("size_bytes") or 0) for row in rows) / 1024 / 1024,
                2,
            ),
        },
        "dependencies": sorted(rows, key=lambda row: (row["dev"], row["name"].lower())),
        "risks": risks[:200],
        "risk_count": len(risks),
        "audit": "not run",
    }


def audit(root: Path, timeout: int = 60) -> dict[str, Any]:
    manifest = root / MANIFEST
    if not manifest.is_file():
        return {"ok": False, "error": "package.json not found"}
    if not (root / "node_modules").is_dir():
        return {"ok": False, "error": "node_modules not found; run npm install first"}
    try:
        result = subprocess.run(
            ["npm", "audit", "--json", "--omit=dev"],
            cwd=str(root),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=max(10, min(300, timeout)),
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc)[:500]}
    try:
        payload = json.loads(result.stdout or "{}")
    except ValueError:
        return {
            "ok": False,
            "error": (result.stderr or result.stdout or "npm audit failed")[:500],
        }
    metadata = payload.get("metadata") or {}
    vulnerabilities = metadata.get("vulnerabilities") or {}
    return {
        "ok": True,
        "exit_code": result.returncode,
        "vulnerabilities": vulnerabilities,
        "total": sum(int(value or 0) for value in vulnerabilities.values()),
        "raw": payload if len(result.stdout or "") < 20_000 else {},
    }


def context_text(root: Path, max_chars: int = 2200) -> str:
    report = analyze(root)
    if not report.get("enabled"):
        return ""
    lines = ["## Зависимости"]
    counts = report["counts"]
    lines.append(
        f"Production: {counts['production']}, dev: {counts['dev']}, lockfile: "
        f"{report.get('lockfile') or 'нет'}"
    )
    if report["risks"]:
        lines.append("Требует внимания:")
        for risk in report["risks"][:12]:
            prefix = f"{risk['name']}: " if risk["name"] else ""
            lines.append(f"- {prefix}{risk['message']}")
    return "\n".join(lines)[:max_chars]
