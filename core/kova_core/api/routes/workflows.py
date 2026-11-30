from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..deps import require_hub
from ...domain.enums import Engine, TaskType
from ...domain.task import Task
from ...domain.workflow import Workflow
from ...storage.workflows import (
    WorkflowError,
    create_task_from_workflow,
    delete_workflow,
    duplicate_workflow,
    get_workflow,
    list_workflows,
    save_workflow,
)

router = APIRouter(prefix="/workflows", tags=["workflows"])


class WorkflowStepRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    prompt: str = Field(default="", max_length=1000)


class WorkflowRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=2000)
    engine: Engine = Engine.generic
    type: TaskType = TaskType.model
    goal: str = Field(default="", max_length=4000)
    criteria: list[str] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    steps: list[WorkflowStepRequest] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)


class WorkflowTaskRequest(BaseModel):
    title: str = Field(default="", max_length=200)


def _detail(exc: WorkflowError) -> HTTPException:
    return HTTPException(status_code=400, detail=str(exc))


@router.get("", response_model=list[Workflow])
def workflows(hub: Path = Depends(require_hub)) -> list[Workflow]:
    return list_workflows(hub)


@router.get("/{workflow_id}", response_model=Workflow)
def workflow(workflow_id: str, hub: Path = Depends(require_hub)) -> Workflow:
    row = get_workflow(hub, workflow_id)
    if row is None:
        raise HTTPException(status_code=404, detail="workflow not found")
    return row


@router.post("", response_model=Workflow, status_code=201)
def create_workflow(
    payload: WorkflowRequest,
    hub: Path = Depends(require_hub),
) -> Workflow:
    try:
        return save_workflow(hub, payload.model_dump())
    except WorkflowError as exc:
        raise _detail(exc) from exc


@router.put("/{workflow_id}", response_model=Workflow)
def update_workflow(
    workflow_id: str,
    payload: WorkflowRequest,
    hub: Path = Depends(require_hub),
) -> Workflow:
    try:
        return save_workflow(hub, {**payload.model_dump(), "id": workflow_id})
    except WorkflowError as exc:
        raise _detail(exc) from exc


@router.delete("/{workflow_id}", status_code=204)
def delete_workflow_route(workflow_id: str, hub: Path = Depends(require_hub)) -> None:
    try:
        removed = delete_workflow(hub, workflow_id)
    except WorkflowError as exc:
        raise _detail(exc) from exc
    if not removed:
        raise HTTPException(status_code=404, detail="workflow not found")


@router.post("/{workflow_id}/duplicate", response_model=Workflow, status_code=201)
def duplicate_workflow_route(
    workflow_id: str,
    hub: Path = Depends(require_hub),
) -> Workflow:
    try:
        return duplicate_workflow(hub, workflow_id)
    except WorkflowError as exc:
        raise _detail(exc) from exc


@router.post("/{workflow_id}/task", response_model=Task, status_code=201)
def create_task_route(
    workflow_id: str,
    payload: WorkflowTaskRequest,
    hub: Path = Depends(require_hub),
) -> Task:
    row = get_workflow(hub, workflow_id)
    if row is None:
        raise HTTPException(status_code=404, detail="workflow not found")
    try:
        return create_task_from_workflow(hub, row, payload.title)
    except (OSError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
