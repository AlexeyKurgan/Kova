from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from ... import decisions
from ...domain.ledger import LedgerEvent
from ...storage.ledger import append_event
from ..deps import require_hub

router = APIRouter(prefix="/decisions", tags=["decisions"])


class DecisionRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    context: str = ""
    decision: str = ""
    consequences: str = ""
    task_id: str = ""

    @field_validator("title")
    @classmethod
    def _title_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("title is required")
        return cleaned


class DecisionResponse(BaseModel):
    path: str
    exists: bool
    decisions: list[dict[str, Any]] = Field(default_factory=list)
    text: str = ""


@router.get("", response_model=DecisionResponse)
def list_decisions_route(hub: Path = Depends(require_hub)) -> DecisionResponse:
    path = hub / decisions.FILE_NAME
    return DecisionResponse(
        path=str(path),
        exists=path.is_file(),
        decisions=decisions.list_decisions(hub),
        text=decisions.decisions_text(hub),
    )


@router.post("", status_code=201)
def create_decision(
    payload: DecisionRequest,
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    try:
        row = decisions.append_decision(
            hub,
            payload.title,
            context=payload.context,
            decision=payload.decision,
            consequences=payload.consequences,
            task_id=payload.task_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    append_event(
        hub,
        LedgerEvent(
            type="project.decision",
            subject=payload.task_id or payload.title,
            data={"title": payload.title, "task_id": payload.task_id},
        ),
    )
    return row
