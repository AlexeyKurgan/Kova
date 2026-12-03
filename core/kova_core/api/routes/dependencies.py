from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ... import dependency_policy
from ..deps import require_hub

router = APIRouter(prefix="/dependencies", tags=["dependencies"])


class AuditRequest(BaseModel):
    timeout: int = Field(default=60, ge=10, le=300)


@router.get("")
def get_dependencies(hub: Path = Depends(require_hub)) -> dict[str, Any]:
    return dependency_policy.analyze(hub.parent)


@router.post("/audit")
def audit_dependencies(
    payload: AuditRequest,
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    return dependency_policy.audit(hub.parent, payload.timeout)
