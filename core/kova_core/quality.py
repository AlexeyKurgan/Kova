"""Task artifact registry and deterministic quality gates.

Artifacts are project files produced by a task run, linked assets, or imported
responses. Quality gates are cheap, deterministic checks over those artifacts,
the task criteria, configured validation commands, engine contracts and the
latest run. They are not a replacement for Review: they answer "is there a
result, does it exist, and did the checks we can run actually pass?".
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REGISTRY_VERSION = 1
MAX_ARTIFACTS = 200
MAX_HASH_BYTES = 64 * 1024 * 1024

KIND_BY_EXT = {
    ".md": "document",
    ".markdown": "document",
    ".txt": "document",
    ".pdf": "document",
    ".doc": "document",
    ".docx": "document",
    ".py": "code",
    ".js": "code",
    ".mjs": "code",
    ".ts": "code",
    ".tsx": "code",
    ".jsx": "code",
    ".cs": "code",
    ".cpp": "code",
    ".c": "code",
    ".h": "code",
    ".hpp": "code",
    ".gd": "code",
    ".lua": "code",
    ".luau": "code",
    ".sh": "code",
    ".ps1": "code",
    ".css": "code",
    ".scss": "code",
    ".html": "code",
    ".json": "data",
    ".yaml": "data",
    ".yml": "data",
    ".toml": "data",
    ".ini": "data",
    ".csv": "data",
    ".blend": "model",
    ".fbx": "model",
    ".glb": "model",
    ".gltf": "model",
    ".obj": "model",
    ".rbxm": "model",
    ".rbxmx": "model",
    ".uasset": "model",
    ".unity": "model",
    ".png": "image",
    ".jpg": "image",
    ".jpeg": "image",
    ".webp": "image",
    ".tga": "image",
    ".bmp": "image",
    ".gif": "image",
    ".exr": "image",
    ".wav": "audio",
    ".mp3": "audio",
    ".ogg": "audio",
    ".flac": "audio",
    ".mp4": "video",
    ".mov": "video",
    ".webm": "video",
}

IGNORED_PARTS = {
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    "__pycache__",
    "snapshots",
    ".cache",
    "Library",
    "Temp",
    "Logs",
    "DerivedDataCache",
    "Intermediate",
    "Binaries",
}

CODE_KINDS = {"code"}
DOC_KINDS = {"document"}
MODEL_KINDS = {"model"}
MODEL_TASK_TYPES = {"model", "animation", "texture", "effect", "export"}


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _registry_path(hub: Path) -> Path:
    return hub / "memory" / "artifacts.json"


def _gates_path(hub: Path, task_id: str) -> Path:
    return hub / "checks" / "gates" / f"{task_id}.json"


def _kind(path: str, declared: str = "") -> str:
    if declared:
        return declared
    return KIND_BY_EXT.get(Path(path).suffix.lower(), "other")


def _resolve(hub: Path, relative: str) -> Path | None:
    value = str(relative or "").replace("\\", "/").strip()
    if not value:
        return None
    if value.startswith("../") or value.startswith("/") or ":" in value:
        return None
    project = hub.parent
    candidates = [project / value, hub / value]
    for candidate in candidates:
        try:
            resolved = candidate.resolve()
            resolved.relative_to(project.resolve())
        except (OSError, ValueError):
            continue
        if resolved.is_file():
            return resolved
    return None


def _project_relative(hub: Path, target: Path) -> str:
    return target.resolve().relative_to(hub.parent.resolve()).as_posix()


def _hash(path: Path) -> str:
    try:
        if path.stat().st_size > MAX_HASH_BYTES:
            return ""
    except OSError:
        return ""
    digest = hashlib.sha256()
    try:
        with path.open("rb") as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(chunk)
    except OSError:
        return ""
    return digest.hexdigest()


def _artifact(
    hub: Path,
    *,
    task_id: str,
    run_id: str,
    path: str,
    kind: str,
    origin: str,
    status: str,
    created_at: str,
) -> dict[str, Any] | None:
    relative = str(path or "").replace("\\", "/").strip()
    if not relative or any(part in IGNORED_PARTS for part in Path(relative).parts):
        return None
    target = _resolve(hub, relative)
    if target is not None:
        relative = _project_relative(hub, target)
        exists = True
        size = target.stat().st_size
        digest = _hash(target)
    else:
        exists = False
        size = 0
        digest = ""
    artifact_id = "artreg_" + hashlib.sha1(
        f"{task_id}|{relative}".encode("utf-8")
    ).hexdigest()[:16]
    return {
        "id": artifact_id,
        "task_id": task_id,
        "run_id": run_id,
        "path": relative,
        "kind": _kind(relative, kind),
        "origin": origin,
        "status": status,
        "size": size,
        "hash": digest,
        "exists": exists,
        "created_at": created_at,
    }


def _latest_run(hub: Path, task_id: str) -> dict[str, Any] | None:
    from .agents.runner import list_runs

    runs = list_runs(hub, task_id, limit=20)
    for run in runs:
        if run.get("status") in {"succeeded", "failed", "cancelled", "interrupted"}:
            return run
    return runs[0] if runs else None


def _read_registry(hub: Path) -> dict[str, Any]:
    try:
        data = json.loads(_registry_path(hub).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict) or data.get("version") != REGISTRY_VERSION:
        data = {"version": REGISTRY_VERSION, "updated_at": "", "tasks": {}}
    if not isinstance(data.get("tasks"), dict):
        data["tasks"] = {}
    return data


def _write_registry(hub: Path, data: dict[str, Any]) -> None:
    target = _registry_path(hub)
    target.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "version": REGISTRY_VERSION,
        "updated_at": _now(),
        "tasks": data.get("tasks") or {},
    }
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(target)


def list_task_artifacts(hub: Path, task_id: str) -> list[dict[str, Any]]:
    data = _read_registry(hub)
    row = (data.get("tasks") or {}).get(task_id) or {}
    artifacts = row.get("artifacts") if isinstance(row, dict) else []
    return [item for item in artifacts or [] if isinstance(item, dict)]


def scan_task_artifacts(
    hub: Path,
    task: Any,
    run: dict[str, Any] | None = None,
    persist: bool = True,
) -> list[dict[str, Any]]:
    task_id = str(getattr(task, "id", "") or "")
    latest = run if run is not None else _latest_run(hub, task_id)
    run_id = str((latest or {}).get("id") or "")
    created_at = _now()
    rows: dict[str, dict[str, Any]] = {}

    def add(path: str, kind: str, origin: str, status: str) -> None:
        artifact = _artifact(
            hub,
            task_id=task_id,
            run_id=run_id if origin == "run" else "",
            path=path,
            kind=kind,
            origin=origin,
            status=status,
            created_at=created_at,
        )
        if artifact is None:
            return
        current = rows.get(artifact["path"])
        if current is None or (current.get("origin") != "run" and origin == "run"):
            rows[artifact["path"]] = artifact

    for change in (latest or {}).get("changes") or []:
        if not isinstance(change, dict):
            continue
        status = str(change.get("status") or "")
        if status not in {"added", "modified"}:
            continue
        add(str(change.get("path") or ""), "", "run", status)

    for ref in getattr(task, "artifacts", []) or []:
        path = str(getattr(ref, "path", "") or "")
        kind = str(getattr(ref, "kind", "") or "")
        if path:
            add(path, kind or "document", "task", "added")

    task_asset_ids = list(getattr(task, "asset_ids", []) or [])
    if task_asset_ids:
        from .storage.assets import get_asset

        for asset_id in task_asset_ids:
            asset = get_asset(hub, str(asset_id))
            if asset is None or not asset.path:
                continue
            kind = "model" if asset.type.value in MODEL_TASK_TYPES else "other"
            add(str(asset.path), kind, "asset", "current")

    artifacts = sorted(
        rows.values(),
        key=lambda item: (item.get("origin") != "run", str(item.get("path") or "")),
    )[:MAX_ARTIFACTS]
    if persist and task_id:
        data = _read_registry(hub)
        data.setdefault("tasks", {})[task_id] = {
            "run_id": run_id,
            "updated_at": created_at,
            "artifacts": artifacts,
        }
        _write_registry(hub, data)
    return artifacts


def _gate(
    gate_id: str,
    label: str,
    status: str,
    detail: str = "",
    severity: str = "error",
    path: str = "",
) -> dict[str, Any]:
    return {
        "id": gate_id,
        "label": label,
        "status": status,
        "severity": severity,
        "detail": detail,
        "path": path,
    }


def _latest_validation(hub: Path, task: Any) -> list[dict[str, Any]]:
    from .checks.validation import list_validation_results

    rows = list_validation_results(hub, str(getattr(task, "id", "") or ""))
    latest: dict[str, dict[str, Any]] = {}
    for row in rows:
        key = str(row.get("command_id") or row.get("id") or "")
        if not key:
            continue
        current = latest.get(key)
        if current is None or str(row.get("created_at") or "") >= str(
            current.get("created_at") or ""
        ):
            latest[key] = row
    return list(latest.values())


def _contract_gates(hub: Path, task: Any) -> list[dict[str, Any]]:
    asset_ids = list(getattr(task, "asset_ids", []) or [])
    if not asset_ids:
        return []
    from .checks.contracts import contract_checks
    from .storage.assets import get_asset

    warnings: list[str] = []
    failed: list[str] = []
    for asset_id in asset_ids:
        asset = get_asset(hub, str(asset_id))
        if asset is None:
            continue
        for check in contract_checks(asset):
            message = check.display_message or check.message
            if not message:
                continue
            if check.status.value in {"failed", "error"}:
                failed.append(f"{asset.name}: {message}")
            elif check.status.value == "warning":
                warnings.append(f"{asset.name}: {message}")
    if failed:
        return [_gate("contract", "Контракт движка", "failed", "; ".join(failed[:4]))]
    if warnings:
        return [
            _gate(
                "contract",
                "Контракт движка",
                "warning",
                "; ".join(warnings[:4]),
                severity="warning",
            )
        ]
    return [
        _gate(
            "contract",
            "Контракт движка",
            "passed",
            f"Проверено ассетов: {len(asset_ids)}",
        )
    ]


def evaluate_task(
    hub: Path,
    task: Any,
    run: dict[str, Any] | None = None,
    persist: bool = True,
) -> dict[str, Any]:
    task_id = str(getattr(task, "id", "") or "")
    task_type = str(getattr(getattr(task, "type", None), "value", "") or "")
    artifacts = scan_task_artifacts(hub, task, run=run, persist=persist)
    latest = run if run is not None else _latest_run(hub, task_id)
    latest_status = str((latest or {}).get("status") or "")
    gates: list[dict[str, Any]] = []

    if latest is None:
        gates.append(
            _gate(
                "run",
                "Запуск",
                "warning",
                "Запусков ещё не было.",
                severity="warning",
            )
        )
    elif latest_status == "succeeded":
        gates.append(_gate("run", "Запуск", "passed", "Агент завершил работу."))
    elif latest_status in {"failed", "cancelled", "interrupted"}:
        gates.append(
            _gate(
                "run",
                "Запуск",
                "failed",
                str(latest.get("error") or f"Статус запуска: {latest_status}"),
            )
        )
    else:
        gates.append(
            _gate(
                "run",
                "Запуск",
                "warning",
                f"Запуск ещё идёт: {latest_status}.",
                severity="warning",
            )
        )

    if artifacts:
        gates.append(
            _gate(
                "artifacts",
                "Артефакты",
                "passed",
                f"Найдено файлов: {len(artifacts)}",
            )
        )
    elif latest_status == "succeeded":
        gates.append(
            _gate(
                "artifacts",
                "Артефакты",
                "failed",
                "Запуск завершён, но результирующих файлов нет.",
            )
        )
    else:
        gates.append(
            _gate(
                "artifacts",
                "Артефакты",
                "warning",
                "Результирующих файлов нет — проверь результат вручную.",
                severity="warning",
            )
        )

    missing = [item for item in artifacts if not item.get("exists")]
    if missing:
        gates.append(
            _gate(
                "files",
                "Файлы",
                "failed",
                "Не найдены: " + ", ".join(str(item.get("path")) for item in missing[:4]),
            )
        )
    else:
        gates.append(
            _gate(
                "files",
                "Файлы",
                "passed",
                "Все артефакты на месте." if artifacts else "Проверять нечего.",
            )
        )

    kinds = {
        str(item.get("kind") or "")
        for item in artifacts
        if item.get("exists")
    }
    if task_type == "document" or task_type == "design":
        if kinds & DOC_KINDS:
            gates.append(_gate("expectation", "Документ", "passed", "Документ создан или обновлён."))
        else:
            gates.append(
                _gate(
                    "expectation",
                    "Документ",
                    "failed",
                    "Для этой задачи нужен Markdown-документ в проекте.",
                )
            )
    elif task_type == "code":
        if kinds & CODE_KINDS:
            gates.append(_gate("expectation", "Код", "passed", "Изменённые файлы кода найдены."))
        elif artifacts:
            gates.append(
                _gate(
                    "expectation",
                    "Код",
                    "warning",
                    "Файлы кода не изменены — результат только в ответе агента.",
                    severity="warning",
                )
            )
        else:
            gates.append(_gate("expectation", "Код", "failed", "Нет файлов кода."))
    elif task_type in MODEL_TASK_TYPES:
        if kinds & MODEL_KINDS:
            gates.append(_gate("expectation", "Модель", "passed", "Файл модели найден."))
        else:
            gates.append(
                _gate(
                    "expectation",
                    "Модель",
                    "warning",
                    "Файл модели не найден среди артефактов.",
                    severity="warning",
                )
            )

    validation = _latest_validation(hub, task)
    if getattr(task, "validation", None):
        failed = [row for row in validation if row.get("status") in {"failed", "error", "timeout"}]
        passed = [row for row in validation if row.get("status") == "passed"]
        if failed:
            gates.append(
                _gate(
                    "validation",
                    "Проверки задачи",
                    "failed",
                    "; ".join(
                        f"{row.get('label')}: {row.get('error') or 'код ' + str(row.get('exit_code'))}"
                        for row in failed[:3]
                    ),
                )
            )
        elif passed:
            gates.append(
                _gate(
                    "validation",
                    "Проверки задачи",
                    "passed",
                    f"Пройдено команд: {len(passed)}",
                )
            )
        else:
            gates.append(
                _gate(
                    "validation",
                    "Проверки задачи",
                    "warning",
                    "Проверки настроены, но ещё не запускались.",
                    severity="warning",
                )
            )
    else:
        gates.append(
            _gate(
                "validation",
                "Проверки задачи",
                "skipped",
                "Команды проверки не настроены.",
                severity="info",
            )
        )

    criteria = list(getattr(task, "criteria", []) or [])
    if criteria:
        done = sum(1 for item in criteria if getattr(item, "done", False))
        status = "passed" if done == len(criteria) else "warning"
        gates.append(
            _gate(
                "criteria",
                "Критерии",
                status,
                f"Отмечено {done} из {len(criteria)}.",
                severity="warning",
            )
        )
    else:
        gates.append(
            _gate(
                "criteria",
                "Критерии",
                "skipped",
                "Критерии не заданы.",
                severity="info",
            )
        )

    if latest_status == "succeeded":
        if latest.get("snapshot_id"):
            gates.append(_gate("snapshot", "Снапшот", "passed", str(latest.get("snapshot_id"))))
        else:
            gates.append(
                _gate(
                    "snapshot",
                    "Снапшот",
                    "warning",
                    "Запуск был без снапшота — откат недоступен.",
                    severity="warning",
                )
            )
    else:
        gates.append(
            _gate("snapshot", "Снапшот", "skipped", "Нет завершённого запуска.", severity="info")
        )

    gates.extend(_contract_gates(hub, task))

    try:
        from .engines import adapters
        from .storage.projects import load_project

        pipeline = adapters.public_pipeline(hub, task, load_project(hub))
        roots = [str(item) for item in pipeline.get("source_roots") or []]
        present = [root for root in roots if (hub.parent / root).exists()]
        if not roots:
            gates.append(_gate("pipeline", "Пайплайн", "skipped", "Нет правил пайплайна.", severity="info"))
        elif present:
            gates.append(
                _gate(
                    "pipeline",
                    "Пайплайн",
                    "passed",
                    f"{pipeline.get('label')} · {', '.join(present[:3])}",
                )
            )
        else:
            gates.append(
                _gate(
                    "pipeline",
                    "Пайплайн",
                    "warning",
                    f"Папки пайплайна не найдены: {', '.join(roots[:4])}",
                    severity="warning",
                )
            )
    except (OSError, ValueError):
        pass

    failed = [gate for gate in gates if gate.get("status") == "failed" and gate.get("severity") == "error"]
    warnings = [gate for gate in gates if gate.get("status") == "warning"]
    status = "failed" if failed else "warning" if warnings else "passed"
    report = {
        "task_id": task_id,
        "run_id": str((latest or {}).get("id") or ""),
        "evaluated_at": _now(),
        "status": status,
        "gates": gates,
        "artifacts": artifacts,
        "counts": {
            "passed": sum(1 for gate in gates if gate.get("status") == "passed"),
            "warnings": len(warnings),
            "failed": len(failed),
            "artifacts": len(artifacts),
        },
    }
    if persist and task_id:
        target = _gates_path(hub, task_id)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    return report


def load_report(hub: Path, task_id: str) -> dict[str, Any] | None:
    try:
        data = json.loads(_gates_path(hub, task_id).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def after_run(hub: Path, task: Any, run: dict[str, Any]) -> dict[str, Any]:
    scan_task_artifacts(hub, task, run=run)
    return evaluate_task(hub, task, run=run)
