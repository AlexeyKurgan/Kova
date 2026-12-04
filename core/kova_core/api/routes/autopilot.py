import re
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ...agents import autopilot
from ...agents.providers import get_provider
from ...domain.autopilot import AutopilotConfig, AutopilotState
from ...storage.autopilot import load_autopilot, save_autopilot
from ...storage.tasks import list_tasks
from ..deps import require_hub

router = APIRouter(prefix="/autopilot", tags=["autopilot"])


class AutopilotConfigUpdate(BaseModel):
    enabled: bool | None = None
    start_at: str | None = None
    module: str | None = None
    implementer_provider: str | None = None
    implementer_model: str | None = None
    reviewer_provider: str | None = None
    reviewer_model: str | None = None
    planner_provider: str | None = None
    planner_model: str | None = None
    max_rounds: int | None = Field(default=None, ge=1, le=3)


class AutopilotStartRequest(BaseModel):
    module: str = ""
    implementer_provider: str = ""
    implementer_model: str = ""
    reviewer_provider: str = ""
    reviewer_model: str = ""
    max_rounds: int = 2


class AutopilotPlanRequest(BaseModel):
    module: str
    goal: str
    planner_provider: str
    planner_model: str = ""
    max_tasks: int = Field(default=8, ge=2, le=12)


@router.get("", response_model=AutopilotState)
def get_autopilot(hub: Path = Depends(require_hub)) -> AutopilotState:
    return load_autopilot(hub)


@router.get("/modules")
def get_modules(hub: Path = Depends(require_hub)) -> list[dict]:
    return autopilot.list_modules(hub)


@router.get("/modules/{module}")
def get_module_graph(module: str, hub: Path = Depends(require_hub)) -> dict:
    graph = autopilot.module_graph(hub, module)
    if graph is None:
        raise HTTPException(status_code=404, detail="module not found")
    return graph


@router.post("/plan")
def plan_module(
    payload: AutopilotPlanRequest,
    hub: Path = Depends(require_hub),
) -> dict:
    planner = get_provider(payload.planner_provider)
    if planner is None:
        raise HTTPException(status_code=404, detail="planner provider not found")
    if not planner.get("installed"):
        raise HTTPException(status_code=422, detail="planner provider is not installed")
    try:
        tasks = autopilot.generate_plan(
            hub,
            payload.module,
            payload.goal,
            payload.planner_provider,
            payload.max_tasks,
            payload.planner_model,
        )
    except (OSError, RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    state = load_autopilot(hub)
    state.config.module = payload.module.strip()[:120]
    state.config.planner_provider = payload.planner_provider
    state.config.planner_model = payload.planner_model
    save_autopilot(hub, state)
    return {
        "module": state.config.module,
        "tasks": [task.model_dump(mode="json") for task in tasks],
        "graph": autopilot.module_graph(hub, state.config.module),
    }


@router.patch("", response_model=AutopilotState)
def update_autopilot(
    payload: AutopilotConfigUpdate,
    hub: Path = Depends(require_hub),
) -> AutopilotState:
    state = load_autopilot(hub)
    updates = payload.model_dump(exclude_unset=True)
    config = state.config
    for key, value in updates.items():
        setattr(config, key, value)
    if config.start_at and not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", config.start_at):
        raise HTTPException(status_code=422, detail="start_at must be HH:MM")
    config.max_rounds = max(1, min(3, int(config.max_rounds or 2)))
    save_autopilot(hub, state)
    return state


@router.post("/start", response_model=AutopilotState)
def start_autopilot(
    payload: AutopilotStartRequest,
    hub: Path = Depends(require_hub),
) -> AutopilotState:
    if autopilot.autopilot_running():
        raise HTTPException(status_code=409, detail="autopilot is already running")
    state = load_autopilot(hub)
    config = state.config
    config.module = payload.module or config.module
    config.implementer_provider = (
        payload.implementer_provider or config.implementer_provider
    )
    config.implementer_model = payload.implementer_model
    config.reviewer_provider = payload.reviewer_provider or config.reviewer_provider
    config.reviewer_model = payload.reviewer_model
    config.max_rounds = max(1, min(3, int(payload.max_rounds or config.max_rounds)))
    if not config.module:
        raise HTTPException(status_code=422, detail="module is required")
    if not config.implementer_provider or not config.reviewer_provider:
        raise HTTPException(status_code=422, detail="implementer and reviewer are required")
    implementer = get_provider(config.implementer_provider)
    reviewer = get_provider(config.reviewer_provider)
    if implementer is None:
        raise HTTPException(status_code=404, detail="implementer provider not found")
    if reviewer is None:
        raise HTTPException(status_code=404, detail="reviewer provider not found")
    if not autopilot.reviewer_is_independent(config):
        raise HTTPException(
            status_code=422,
            detail="reviewer must differ from implementer by provider or model",
        )
    if str(reviewer.get("kind") or "cli") != "api" and not (
        reviewer.get("read_only_args") or reviewer.get("chat_args")
    ):
        raise HTTPException(
            status_code=422,
            detail="reviewer provider has no read-only mode",
        )
    if not any(task.module == config.module for task in list_tasks(hub)):
        raise HTTPException(status_code=404, detail="module not found")
    try:
        autopilot.begin_run(hub, config)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return load_autopilot(hub)


@router.post("/stop", response_model=AutopilotState)
def stop_autopilot(hub: Path = Depends(require_hub)) -> AutopilotState:
    autopilot.stop_autopilot()
    return load_autopilot(hub)
