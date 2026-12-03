from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends

from ... import handoff
from ..deps import require_hub

router = APIRouter(prefix="/handoff", tags=["handoff"])


@router.get("")
def get_handoff(hub: Path = Depends(require_hub)) -> dict[str, Any]:
    return handoff.build_handoff(hub)


@router.post("/seen")
def mark_handoff_seen(hub: Path = Depends(require_hub)) -> dict[str, Any]:
    return handoff.mark_seen(hub)
