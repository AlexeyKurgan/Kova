from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException

from ... import quality
from ...storage.tasks import get_task
from ..deps import require_hub

router = APIRouter(prefix="/quality", tags=["quality"])


def _require_task(hub: Path, task_id: str):
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    return task


@router.get("")
def get_quality(
    task_id: str,
    refresh: bool = False,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    task = _require_task(hub, task_id)
    if not refresh:
        report = quality.load_report(hub, task_id)
        if report is not None:
            return report
    return quality.evaluate_task(hub, task)


@router.post("/run")
def run_quality(
    task_id: str,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    task = _require_task(hub, task_id)
    return quality.evaluate_task(hub, task)


@router.get("/artifacts")
def get_artifacts(
    task_id: str,
    hub: Path = Depends(require_hub),
) -> list[dict[str, object]]:
    task = _require_task(hub, task_id)
    rows = quality.list_task_artifacts(hub, task_id)
    if not rows:
        rows = quality.scan_task_artifacts(hub, task)
    return rows


@router.post("/artifacts/scan")
def scan_artifacts(
    task_id: str,
    hub: Path = Depends(require_hub),
) -> list[dict[str, object]]:
    task = _require_task(hub, task_id)
    return quality.scan_task_artifacts(hub, task)
