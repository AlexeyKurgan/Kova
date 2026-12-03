from pathlib import Path
from typing import Any

from fastapi import APIRouter, Body, Depends

from ... import architecture
from ..deps import require_hub

router = APIRouter(prefix="/architecture", tags=["architecture"])


@router.get("")
def get_architecture(hub: Path = Depends(require_hub)) -> dict[str, Any]:
    target = architecture.path(hub)
    return {
        "path": str(target),
        "exists": target.is_file(),
        "rules": architecture.load(hub),
    }


@router.put("")
def put_architecture(
    payload: dict[str, Any] = Body(...),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    rules = architecture.save(hub, payload)
    return {
        "path": str(architecture.path(hub)),
        "exists": True,
        "rules": rules,
    }


@router.get("/check")
def check_architecture(hub: Path = Depends(require_hub)) -> dict[str, Any]:
    return architecture.check(hub.parent)
