from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Query

from ... import project_health
from ..deps import require_hub

router = APIRouter(prefix="/project-health", tags=["project-health"])


@router.get("")
def get_health(
    include_unused: bool = Query(default=False),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    return project_health.build_health(hub, include_unused=include_unused)
