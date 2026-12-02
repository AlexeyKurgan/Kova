from pathlib import Path
from typing import Any

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from ... import quality_gate
from ...agents.runner import get_run
from ...storage.tasks import get_task
from ..deps import require_hub

router = APIRouter(prefix="/quality-gate", tags=["quality-gate"])


class RulesResponse(BaseModel):
    path: str
    exists: bool
    rules: dict[str, Any]


class TrashRequest(BaseModel):
    paths: list[str] = Field(default_factory=list)


@router.get("/rules", response_model=RulesResponse)
def get_rules(hub: Path = Depends(require_hub)) -> RulesResponse:
    root = hub.parent
    path = quality_gate.rules_path(root)
    return RulesResponse(
        path=str(path),
        exists=path.is_file(),
        rules=quality_gate.load_rules(root),
    )


@router.put("/rules", response_model=RulesResponse)
def put_rules(
    payload: dict[str, Any] = Body(...),
    hub: Path = Depends(require_hub),
) -> RulesResponse:
    root = hub.parent
    rules = quality_gate.save_rules(root, payload)
    return RulesResponse(
        path=str(quality_gate.rules_path(root)),
        exists=True,
        rules=rules,
    )


@router.get("/run/{run_id}")
def run_report(run_id: str, hub: Path = Depends(require_hub)) -> dict[str, Any]:
    record = get_run(hub, run_id)
    if record is None:
        raise HTTPException(status_code=404, detail="run not found")
    stored = record.get("quality")
    if isinstance(stored, dict) and stored.get("files"):
        return stored
    task = get_task(hub, str(record.get("task_id") or ""))
    return quality_gate.build_run_report(hub, task, record)


@router.get("/scan")
def scan(
    include_unused: bool = Query(default=True),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    return quality_gate.hygiene_scan(hub, include_unused=include_unused)


@router.post("/scan")
def scan_post(
    include_unused: bool = Query(default=True),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    return quality_gate.hygiene_scan(hub, include_unused=include_unused)


@router.post("/trash")
def trash(payload: TrashRequest, hub: Path = Depends(require_hub)) -> dict[str, Any]:
    if not payload.paths:
        raise HTTPException(status_code=400, detail="paths are empty")
    return quality_gate.trash_paths(hub, payload.paths)
