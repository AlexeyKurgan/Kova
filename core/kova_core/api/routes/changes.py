from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends

from ... import external_changes
from ..deps import require_hub

router = APIRouter(prefix="/changes", tags=["changes"])


@router.get("")
def list_changes(hub: Path = Depends(require_hub)) -> dict[str, Any]:
    return external_changes.detect(hub)


@router.post("/ack")
def acknowledge_changes(hub: Path = Depends(require_hub)) -> dict[str, Any]:
    return external_changes.acknowledge(hub)
