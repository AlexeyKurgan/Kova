from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Header, Query

from ..deps import require_hub
from ... import project_index, project_memory as project_memory_store
from ...memory import search_memory

router = APIRouter(prefix="/memory", tags=["memory"])


@router.get("/search")
def search(
    q: str = Query(default="", max_length=200),
    limit: int = Query(default=50, ge=1, le=200),
    granularity: str = Query(default="day", pattern="^(hour|day|month|year)$"),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    return search_memory(hub, q, limit, granularity)


@router.get("/project")
def project_memory(
    hub: Path = Depends(require_hub),
    x_kova_language: str = Header(default="ru"),
) -> dict[str, Any]:
    return project_memory_store.snapshot(hub, x_kova_language)


@router.get("/recap")
def project_recap(
    days: int = Query(default=30, ge=1, le=365),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    return {"days": days, "text": project_memory_store.recap(hub, days)}


@router.get("/impact")
def project_impact(
    task_id: str = Query(..., min_length=1),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    return {"task_id": task_id, "items": project_memory_store.impact(hub, task_id)}


@router.get("/index")
def project_index_files(
    q: str = Query(default="", max_length=200),
    kind: str = Query(default=""),
    limit: int = Query(default=100, ge=1, le=500),
    refresh: bool = Query(default=False),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    if refresh:
        project_index.scan(hub)
    return project_index.search(hub, q, kind, limit)


@router.get("/context")
def project_context(
    task_id: str = Query(..., min_length=1),
    limit: int = Query(default=12, ge=1, le=40),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    from ...storage.tasks import get_task

    task = get_task(hub, task_id)
    if task is None:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="task not found")
    return project_index.context_pack(hub, task, max_files=limit)
