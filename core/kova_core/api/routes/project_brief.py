from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from ... import project_brief
from ...storage.projects import load_project
from ..deps import require_hub

router = APIRouter(prefix="/project/brief", tags=["project"])


class BriefPayload(BaseModel):
    vision: str = ""
    audience: str = ""
    problem: str = ""
    mvp: list[str] = []
    later: list[str] = []
    never: list[str] = []
    success: list[str] = []
    features: list[dict[str, Any]] = []


@router.get("")
def get_brief(hub: Path = Depends(require_hub)) -> dict[str, Any]:
    brief, exists = project_brief.load(hub)
    return {
        "exists": exists,
        "path": str(project_brief.path(hub)),
        "brief": brief,
        "project": load_project(hub).model_dump(mode="json"),
    }


@router.put("")
def save_brief(payload: BriefPayload, hub: Path = Depends(require_hub)) -> dict[str, Any]:
    brief = project_brief.save(hub, payload.model_dump())
    return {
        "exists": True,
        "path": str(project_brief.path(hub)),
        "brief": brief,
        "project": load_project(hub).model_dump(mode="json"),
    }
