from pathlib import Path
from typing import Any

from fastapi import APIRouter, Body, Depends

from ... import project_profile
from ...domain.ledger import LedgerEvent
from ...storage.ledger import append_event
from ..deps import require_hub

router = APIRouter(prefix="/project-profile", tags=["project-profile"])


@router.get("")
def get_profile(hub: Path = Depends(require_hub)) -> dict[str, Any]:
    path = project_profile.profile_path(hub)
    return {
        "path": str(path),
        "exists": path.is_file(),
        "profile": project_profile.load_profile(hub),
        "kinds": sorted(project_profile.PROFILE_KINDS),
    }


@router.put("")
def put_profile(
    payload: dict[str, Any] = Body(...),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    # The profile screen no longer edits packs directly; packs are toggled in
    # the Content packs card. Merge so an omitted field is not cleared.
    merged = {**project_profile.load_profile(hub), **payload}
    profile = project_profile.save_profile(hub, merged)
    append_event(
        hub,
        LedgerEvent(
            type="project.profile.updated",
            subject=str(profile.get("kind") or ""),
            data={"packs": profile.get("packs") or [], "stack": profile.get("stack") or {}},
        ),
    )
    return {
        "path": str(project_profile.profile_path(hub)),
        "exists": True,
        "profile": profile,
        "kinds": sorted(project_profile.PROFILE_KINDS),
    }
