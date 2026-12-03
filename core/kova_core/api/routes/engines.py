from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ...domain.enums import Engine
from ...domain.ledger import LedgerEvent
from ...integrations.engines import (
    IMPORT_FORMATS,
    detect_engine,
    import_asset_to_engine,
    reimport_project,
)
from ...packages import store
from ...storage.assets import get_asset
from ...storage.ledger import append_event
from ..deps import require_hub
from ...engines import adapters
from ...engines import godot_scene, godot_scene_diff
from ...storage.projects import load_project
from ...storage.tasks import get_task

router = APIRouter(prefix="/engines", tags=["engines"])

SUPPORTED = [Engine.godot, Engine.unity, Engine.unreal, Engine.rpgmaker, Engine.web]


class ReimportRequest(BaseModel):
    timeout: int = 180


class UnityBridgePathRequest(BaseModel):
    path: str = ""
    timeout: int = 180


class BridgeRunRequest(BaseModel):
    timeout: int = 180


class GodotBridgeSceneRequest(BaseModel):
    path: str
    timeout: int = 120


class GodotExportRequest(BaseModel):
    preset: str
    output: str
    timeout: int = 600


@router.get("")
def list_engines(hub: Path = Depends(require_hub)) -> list[dict[str, object]]:
    return [
        detect_engine(engine, hub.parent).model_dump(mode="json")
        for engine in SUPPORTED
    ]


@router.get("/pipeline")
def task_pipeline(
    task_id: str,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    return adapters.public_pipeline(hub, task, load_project(hub))


@router.get("/paths")
def get_engine_paths(hub: Path = Depends(require_hub)) -> dict[str, object]:
    from ...engines import paths as engine_paths

    return {
        "path": str(engine_paths.path(hub)),
        "paths": engine_paths.load(hub),
    }


@router.put("/paths")
def save_engine_paths(
    payload: dict[str, str],
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    from ...engines import paths as engine_paths

    return {
        "path": str(engine_paths.path(hub)),
        "paths": engine_paths.save(hub, payload),
    }


@router.get("/godot/bridge")
def godot_bridge_status(hub: Path = Depends(require_hub)) -> dict[str, object]:
    from ...engines import godot_bridge

    return godot_bridge.status(hub.parent)


@router.post("/godot/bridge/install")
def godot_bridge_install(hub: Path = Depends(require_hub)) -> dict[str, object]:
    from ...engines import godot_bridge

    return godot_bridge.ensure_bridge(hub.parent)


@router.post("/godot/bridge/scene")
def godot_bridge_scene(
    payload: GodotBridgeSceneRequest,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    from ...engines import godot_bridge

    if not payload.path.strip():
        raise HTTPException(status_code=400, detail="scene path is empty")
    try:
        return godot_bridge.read_scene(
            hub.parent, payload.path.strip(), timeout=payload.timeout
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/godot/export")
def godot_export(
    payload: GodotExportRequest,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    from ...engines import godot_bridge

    try:
        return godot_bridge.export_project(
            hub.parent, payload.preset, payload.output, timeout=payload.timeout
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/godot/scenes")
def list_godot_scenes(hub: Path = Depends(require_hub)) -> dict[str, object]:
    return godot_scene.index_project(hub.parent)


@router.get("/godot/scenes/detail")
def get_godot_scene(
    path: str,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    try:
        return godot_scene.find_scene(hub.parent, path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/godot/scenes/diff")
def diff_godot_scene(
    run_id: str,
    path: str,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    from ...agents.runner import get_run
    from ...security.paths import resolve_inside

    run = get_run(hub, run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    snapshot_id = str(run.get("snapshot_id") or "")
    if not snapshot_id:
        raise HTTPException(status_code=400, detail="run has no snapshot")
    relative = path.replace("\\", "/")
    try:
        before_path = resolve_inside(
            hub, Path("snapshots") / snapshot_id / "tree" / relative
        )
        worktree = str(run.get("worktree_path") or "")
        after_root = Path(worktree) if worktree and Path(worktree).is_dir() else hub.parent
        after_path = resolve_inside(after_root, relative)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    before = before_path.read_text(encoding="utf-8", errors="replace") if before_path.is_file() else ""
    after = after_path.read_text(encoding="utf-8", errors="replace") if after_path.is_file() else ""
    return godot_scene_diff.diff_texts(before, after, relative)


@router.get("/unity/bridge")
def unity_bridge_status(hub: Path = Depends(require_hub)) -> dict[str, object]:
    from ...integrations.engines import unity_bridge

    return unity_bridge.status(hub.parent)


@router.post("/unity/bridge/install")
def unity_bridge_install(hub: Path = Depends(require_hub)) -> dict[str, object]:
    from ...integrations.engines import unity_bridge

    return unity_bridge.ensure_bridge(hub.parent)


@router.post("/unity/bridge/project")
def unity_bridge_project(
    payload: UnityBridgePathRequest,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    from ...integrations.engines import unity_bridge

    try:
        return unity_bridge.run_bridge(
            hub.parent, "project_info", timeout=payload.timeout
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/unity/bridge/scene")
def unity_bridge_scene(
    payload: UnityBridgePathRequest,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    from ...integrations.engines import unity_bridge

    if not payload.path.strip():
        raise HTTPException(status_code=400, detail="scene path is empty")
    try:
        return unity_bridge.run_bridge(
            hub.parent, "scene_tree", payload.path, timeout=payload.timeout
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/unity/bridge/prefab")
def unity_bridge_prefab(
    payload: UnityBridgePathRequest,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    from ...integrations.engines import unity_bridge

    if not payload.path.strip():
        raise HTTPException(status_code=400, detail="prefab path is empty")
    try:
        return unity_bridge.run_bridge(
            hub.parent, "prefab_tree", payload.path, timeout=payload.timeout
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/unreal/bridge")
def unreal_bridge_status(hub: Path = Depends(require_hub)) -> dict[str, object]:
    from ...integrations.engines import unreal_bridge

    return unreal_bridge.status(hub.parent)


@router.post("/unreal/bridge/install")
def unreal_bridge_install(hub: Path = Depends(require_hub)) -> dict[str, object]:
    from ...integrations.engines import unreal_bridge

    return unreal_bridge.ensure_bridge(hub.parent)


@router.post("/unreal/bridge/{command}")
def unreal_bridge_run(
    command: str,
    payload: BridgeRunRequest,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    from ...integrations.engines import unreal_bridge

    allowed = {"project_info", "level_actors", "assets"}
    if command not in allowed:
        raise HTTPException(status_code=400, detail="unknown bridge command")
    try:
        return unreal_bridge.run_bridge(hub.parent, command, timeout=payload.timeout)
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{engine}")
def get_engine(engine: Engine, hub: Path = Depends(require_hub)) -> dict[str, object]:
    if engine not in SUPPORTED:
        raise HTTPException(status_code=404, detail="engine is not supported")
    return detect_engine(engine, hub.parent).model_dump(mode="json")


@router.post("/{engine}/reimport")
def reimport_engine(
    engine: Engine,
    payload: ReimportRequest,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    if engine not in (Engine.godot, Engine.unity, Engine.unreal):
        raise HTTPException(
            status_code=400,
            detail="Нативная переиндексация доступна для Godot, Unity и Unreal",
        )
    package = store.get_package(hub, f"{engine.value}-core")
    if package is None or not package.get("installed") or not package.get("enabled"):
        raise HTTPException(
            status_code=400,
            detail=f"Установи и включи пакет {engine.value}-core в разделе «Пакеты»",
        )
    try:
        result = reimport_project(engine, hub.parent, payload.timeout)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    append_event(
        hub,
        LedgerEvent(
            type="engine.reimported",
            subject=engine.value,
            data={
                "status": result.get("status"),
                "exit_code": result.get("exit_code"),
                "duration_ms": result.get("duration_ms"),
            },
        ),
    )
    return result


@router.post("/{engine}/import/{asset_id}")
def import_asset(
    engine: Engine,
    asset_id: str,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    if engine not in IMPORT_FORMATS:
        raise HTTPException(status_code=404, detail="engine is not supported")
    package = store.get_package(hub, f"{engine.value}-core")
    if package is None or not package.get("installed") or not package.get("enabled"):
        raise HTTPException(
            status_code=400,
            detail=f"Установи и включи пакет {engine.value}-core в разделе «Пакеты»",
        )
    asset = get_asset(hub, asset_id)
    if asset is None:
        raise HTTPException(status_code=404, detail="asset not found")
    try:
        result = import_asset_to_engine(engine, hub.parent, hub, asset)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    append_event(
        hub,
        LedgerEvent(
            type="engine.imported",
            subject=asset.id,
            data={"engine": engine.value, **result},
        ),
    )
    return result
