from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from ... import pack_library
from ...domain.ledger import LedgerEvent
from ...storage.ledger import append_event
from ..deps import require_hub

router = APIRouter(prefix="/packs", tags=["packs"])


@router.get("")
def list_packs(hub: Path = Depends(require_hub)) -> list[dict[str, Any]]:
    return pack_library.list_packs(hub)


@router.get("/templates/tasks")
def list_task_templates(hub: Path = Depends(require_hub)) -> list[dict[str, Any]]:
    return pack_library.task_templates(hub)


@router.get("/templates/workflows")
def list_workflow_templates(hub: Path = Depends(require_hub)) -> list[dict[str, Any]]:
    return pack_library.workflow_templates(hub)


@router.get("/{pack_id}")
def get_pack(
    pack_id: str,
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    pack = pack_library.get_pack(pack_id)
    if pack is None:
        raise HTTPException(status_code=404, detail="pack not found")
    profile = pack_library.project_profile.load_profile(hub)
    pack = dict(pack)
    pack["enabled"] = pack["id"] in set(profile.get("packs") or [])
    return pack


@router.get("/{pack_id}/file")
def read_pack_file(
    pack_id: str,
    path: str = Query(...),
) -> dict[str, str]:
    try:
        return {"path": path, "text": pack_library.pack_file(pack_id, path)}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{pack_id}/enable")
def enable_pack(pack_id: str, hub: Path = Depends(require_hub)) -> dict[str, Any]:
    try:
        pack = pack_library.set_pack_enabled(hub, pack_id, True)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    append_event(
        hub,
        LedgerEvent(type="pack.enabled", subject=pack_id, data={"name": pack.get("name")}),
    )
    return pack


@router.post("/{pack_id}/disable")
def disable_pack(pack_id: str, hub: Path = Depends(require_hub)) -> dict[str, Any]:
    try:
        pack = pack_library.set_pack_enabled(hub, pack_id, False)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    append_event(
        hub,
        LedgerEvent(type="pack.disabled", subject=pack_id, data={"name": pack.get("name")}),
    )
    return pack
