from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ...domain.capsule import Capsule
from ...domain.enums import AgentMode, Engine, TaskStatus, TaskType, ValidationMode
from ...domain.ledger import LedgerEvent
from ...domain.review import ReviewItem
from ...domain.task import Criterion, Task, ValidationCommand, WorkflowStep
from ...agents.runner import list_runs
from ... import skills as skill_store
from ...checks.validation import list_validation_results, run_validation, suggest_validation
from ...definition_of_done import apply_template, seed_task, summary as dod_summary
from ...storage.assets import get_asset, link_asset_task, unlink_task_from_assets
from ...storage.capsules import build_capsule, capsule_text, save_capsule
from ...storage.ledger import append_event
from ...storage.projects import load_project
from ...storage.responses import record_response
from ...storage.review import archive_for_task
from ...storage.tasks import (
    get_task,
    list_tasks,
    list_trash,
    purge_task,
    restore_task,
    save_task,
    soft_delete_task,
)
from ..deps import require_hub

router = APIRouter(prefix="/tasks", tags=["tasks"])


class CreateTaskRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    type: TaskType = TaskType.model
    engine: Engine = Engine.generic
    goal: str = ""
    criteria: list[str] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)
    allowed_paths: list[str] = Field(default_factory=list)
    forbidden_paths: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    mode: AgentMode = AgentMode.clipboard
    assigned_agent: str | None = None
    skills: list[str] = Field(default_factory=list)
    asset_ids: list[str] = Field(default_factory=list)
    module: str = ""
    run_provider: str = ""
    run_model: str = ""
    run_effort: str = "auto"
    run_timeout: int = 0
    run_token_budget: int = 0
    parent_task_id: str = ""
    depends_on: list[str] = Field(default_factory=list)
    source_artifact_path: str = ""


class UpdateTaskRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    status: TaskStatus | None = None
    type: TaskType | None = None
    engine: Engine | None = None
    goal: str | None = None
    next_step: str | None = None
    criteria: list[str] | None = None
    constraints: list[str] | None = None
    allowed_paths: list[str] | None = None
    forbidden_paths: list[str] | None = None
    tags: list[str] | None = None
    mode: AgentMode | None = None
    assigned_agent: str | None = None
    skills: list[str] | None = None
    validation_mode: ValidationMode | None = None
    role_id: str | None = None
    criteria_done: list[str] | None = None
    module: str | None = None
    run_provider: str | None = None
    run_model: str | None = None
    run_effort: str | None = None
    run_timeout: int | None = None
    run_token_budget: int | None = None
    parent_task_id: str | None = None
    depends_on: list[str] | None = None
    source_artifact_path: str | None = None


class WorkflowStepRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    prompt: str = ""


class WorkflowStepUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    prompt: str | None = None
    status: str | None = None


class ValidationCommandRequest(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    command: str = Field(min_length=1, max_length=1000)
    timeout: int = Field(default=300, ge=30, le=7200)


class RunValidationRequest(BaseModel):
    command_id: str | None = None
    run_id: str | None = None


class ValidationSuggestion(BaseModel):
    label: str
    command: str
    source: str = ""


class ValidationResult(BaseModel):
    id: str
    task_id: str
    command_id: str
    label: str
    command: str
    status: str
    exit_code: int | None = None
    duration_ms: int = 0
    output: str = ""
    error: str = ""
    log_path: str = ""
    created_at: str = ""
    agent_run_id: str = ""
    agent_session_id: str = ""
    agent_run_status: str = ""
    environment: dict[str, str] = Field(default_factory=dict)


class CapsuleResponse(BaseModel):
    capsule: Capsule
    text: str


class ImportResponseRequest(BaseModel):
    text: str = Field(min_length=1)


class ImportResponseResult(BaseModel):
    task: Task
    review: ReviewItem
    artifact_path: str


def _clean_dependencies(
    hub: Path,
    depends_on: list[str] | None,
    task_id: str = "",
) -> list[str]:
    cleaned = list(dict.fromkeys(str(item).strip() for item in (depends_on or []) if str(item).strip()))
    tasks = {task.id: task for task in list_tasks(hub)}
    for dependency in cleaned:
        if dependency == task_id:
            raise HTTPException(status_code=400, detail="task cannot depend on itself")
        if dependency not in tasks:
            raise HTTPException(status_code=400, detail=f"task dependency not found: {dependency}")
    if task_id:
        visiting: set[str] = set()
        visited: set[str] = set()

        def walk(node: str) -> None:
            if node in visited:
                return
            if node in visiting:
                raise HTTPException(status_code=400, detail="task dependency cycle")
            visiting.add(node)
            task = tasks.get(node)
            dependencies = cleaned if node == task_id else (task.depends_on if task else [])
            for dependency in dependencies:
                walk(dependency)
            visiting.discard(node)
            visited.add(node)

        walk(task_id)
    return cleaned


def _validate_skills(names: list[str], hub: Path) -> list[str]:
    known = {
        str(value)
        for row in skill_store.list_skills(hub)
        for value in (row.get("path"), row.get("id"), row.get("name"))
        if value
    }
    unknown = [name for name in names if name not in known]
    if unknown:
        raise HTTPException(
            status_code=400,
            detail="unknown skill: " + ", ".join(unknown),
        )
    return list(dict.fromkeys(names))


@router.get("", response_model=list[Task])
def get_tasks(hub: Path = Depends(require_hub)) -> list[Task]:
    return list_tasks(hub)


@router.get("/trash", response_model=list[Task])
def get_trash(hub: Path = Depends(require_hub)) -> list[Task]:
    return list_trash(hub)


@router.post("", response_model=Task, status_code=201)
def create_task(payload: CreateTaskRequest, hub: Path = Depends(require_hub)) -> Task:
    engine = (
        Engine.generic
        if payload.type in {TaskType.design, TaskType.document}
        else payload.engine
    )
    dependencies = list(payload.depends_on)
    if payload.parent_task_id and payload.parent_task_id not in dependencies:
        dependencies.append(payload.parent_task_id)
    task = Task(
        title=payload.title,
        type=payload.type,
        engine=engine,
        goal=payload.goal,
        criteria=[Criterion(text=text) for text in payload.criteria],
        constraints=payload.constraints,
        allowed_paths=list(dict.fromkeys(payload.allowed_paths)),
        forbidden_paths=list(dict.fromkeys(payload.forbidden_paths)),
        tags=payload.tags,
        mode=payload.mode,
        assigned_agent=payload.assigned_agent,
        skills=_validate_skills(payload.skills, hub),
        asset_ids=[],
        module=payload.module,
        run_provider=payload.run_provider,
        run_model=payload.run_model,
        run_effort=payload.run_effort,
        run_timeout=payload.run_timeout,
        run_token_budget=payload.run_token_budget,
        parent_task_id=payload.parent_task_id,
        depends_on=_clean_dependencies(hub, dependencies),
        source_artifact_path=payload.source_artifact_path,
    )
    for asset_id in dict.fromkeys(payload.asset_ids):
        asset = get_asset(hub, asset_id)
        if asset is None:
            raise HTTPException(status_code=400, detail=f"asset not found: {asset_id}")
        task.asset_ids.append(asset_id)
    seed_task(task)
    saved = save_task(hub, task)
    for asset_id in saved.asset_ids:
        asset = get_asset(hub, asset_id)
        if asset is not None:
            link_asset_task(hub, asset, saved.id)
    append_event(
        hub,
        LedgerEvent(type="task.created", subject=saved.id, data={"title": saved.title}),
    )
    return saved


@router.patch("/{task_id}", response_model=Task)
def update_task(
    task_id: str,
    payload: UpdateTaskRequest,
    hub: Path = Depends(require_hub),
) -> Task:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")

    updates = payload.model_dump(exclude_unset=True)
    has_done_ids = "criteria_done" in updates
    done_ids = set(updates.pop("criteria_done", None) or [])
    if "criteria" in updates:
        updates["criteria"] = [Criterion(text=text) for text in updates["criteria"]]
    if "skills" in updates:
        updates["skills"] = _validate_skills(updates["skills"] or [], hub)
    if "depends_on" in updates:
        updates["depends_on"] = _clean_dependencies(hub, updates["depends_on"], task_id)

    previous_status = task.status
    for key, value in updates.items():
        setattr(task, key, value)
    if has_done_ids:
        for criterion in task.criteria:
            criterion.done = criterion.id in done_ids

    saved = save_task(hub, task)
    if saved.status is not previous_status:
        append_event(
            hub,
            LedgerEvent(
                type="task.status",
                subject=saved.id,
                data={"from": previous_status.value, "to": saved.status.value},
            ),
        )
    return saved


@router.delete("/{task_id}", status_code=204)
def delete_task_route(task_id: str, hub: Path = Depends(require_hub)) -> None:
    task = get_task(hub, task_id)
    if task is None or task.deleted_at is not None:
        raise HTTPException(status_code=404, detail="task not found")
    archive_for_task(hub, task_id)
    soft_delete_task(hub, task_id)
    append_event(
        hub,
        LedgerEvent(
            type="task.deleted",
            subject=task_id,
            data={"title": task.title, "recoverable": True},
        ),
    )


@router.post("/{task_id}/restore", response_model=Task)
def restore_task_route(task_id: str, hub: Path = Depends(require_hub)) -> Task:
    task = restore_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="удалённая задача не найдена")
    append_event(
        hub,
        LedgerEvent(
            type="task.restored",
            subject=task.id,
            data={"title": task.title},
        ),
    )
    return task


@router.delete("/{task_id}/purge", status_code=204)
def purge_task_route(task_id: str, hub: Path = Depends(require_hub)) -> None:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    unlink_task_from_assets(hub, task_id)
    purge_task(hub, task_id)
    append_event(
        hub,
        LedgerEvent(
            type="task.purged",
            subject=task_id,
            data={"title": task.title},
        ),
    )


@router.post("/{task_id}/workflow", response_model=Task, status_code=201)
def add_workflow_step(
    task_id: str,
    payload: WorkflowStepRequest,
    hub: Path = Depends(require_hub),
) -> Task:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    task.workflow.append(WorkflowStep(title=payload.title, prompt=payload.prompt))
    return save_task(hub, task)


@router.patch("/{task_id}/workflow/{step_id}", response_model=Task)
def update_workflow_step(
    task_id: str,
    step_id: str,
    payload: WorkflowStepUpdate,
    hub: Path = Depends(require_hub),
) -> Task:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    step = next((item for item in task.workflow if item.id == step_id), None)
    if step is None:
        raise HTTPException(status_code=404, detail="step not found")
    if payload.title is not None:
        step.title = payload.title
    if payload.prompt is not None:
        step.prompt = payload.prompt
    if payload.status is not None:
        if payload.status not in {"pending", "active", "done", "failed", "skipped"}:
            raise HTTPException(status_code=400, detail="invalid step status")
        step.status = payload.status
    return save_task(hub, task)


@router.delete("/{task_id}/workflow/{step_id}", response_model=Task)
def delete_workflow_step(
    task_id: str,
    step_id: str,
    hub: Path = Depends(require_hub),
) -> Task:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    remaining = [item for item in task.workflow if item.id != step_id]
    if len(remaining) == len(task.workflow):
        raise HTTPException(status_code=404, detail="step not found")
    task.workflow = remaining
    return save_task(hub, task)


class DefinitionToggleRequest(BaseModel):
    done: bool = True


class DefinitionApplyRequest(BaseModel):
    template: str | None = None


@router.get("/{task_id}/definition")
def get_definition(task_id: str, hub: Path = Depends(require_hub)) -> dict:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    return {
        "item": dod_summary(task),
        "items": [item.model_dump(mode="json") for item in task.definition],
    }


@router.patch("/{task_id}/definition/{item_id}", response_model=Task)
def toggle_definition(
    task_id: str,
    item_id: str,
    payload: DefinitionToggleRequest,
    hub: Path = Depends(require_hub),
) -> Task:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    item = next((row for row in task.definition if row.id == item_id), None)
    if item is None:
        raise HTTPException(status_code=404, detail="definition item not found")
    item.done = payload.done
    task.touch()
    return save_task(hub, task)


@router.post("/{task_id}/definition/apply", response_model=Task)
def apply_definition(
    task_id: str,
    payload: DefinitionApplyRequest,
    hub: Path = Depends(require_hub),
) -> Task:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    apply_template(task, payload.template)
    task.touch()
    return save_task(hub, task)


@router.post("/{task_id}/validation/from-profile", response_model=Task)
def sync_validation_from_profile(
    task_id: str,
    hub: Path = Depends(require_hub),
) -> Task:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    from ... import project_profile

    validation = (project_profile.load_profile(hub).get("validation") or {})
    existing = {(item.label.strip().lower(), item.command.strip()) for item in task.validation}
    added = 0
    for label, command in validation.items():
        key = (str(label).strip().lower(), str(command).strip())
        if not key[0] or not key[1] or key in existing:
            continue
        task.validation.append(
            ValidationCommand(label=str(label).strip()[:80], command=str(command).strip()[:1000])
        )
        existing.add(key)
        added += 1
    if added:
        append_event(
            hub,
            LedgerEvent(
                type="task.validation.synced",
                subject=task.id,
                data={"added": added},
            ),
        )
    return save_task(hub, task)


@router.post("/{task_id}/validation", response_model=Task, status_code=201)
def add_validation_command(
    task_id: str,
    payload: ValidationCommandRequest,
    hub: Path = Depends(require_hub),
) -> Task:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    task.validation.append(
        ValidationCommand(
            label=payload.label.strip(),
            command=payload.command.strip(),
            timeout=payload.timeout,
        )
    )
    saved = save_task(hub, task)
    append_event(
        hub,
        LedgerEvent(
            type="task.validation.added",
            subject=task.id,
            data={"label": payload.label},
        ),
    )
    return saved


@router.delete("/{task_id}/validation/{command_id}", response_model=Task)
def delete_validation_command(
    task_id: str,
    command_id: str,
    hub: Path = Depends(require_hub),
) -> Task:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    task.validation = [item for item in task.validation if item.id != command_id]
    saved = save_task(hub, task)
    append_event(
        hub,
        LedgerEvent(
            type="task.validation.deleted",
            subject=task.id,
            data={"command_id": command_id},
        ),
    )
    return saved


@router.get(
    "/{task_id}/validation/suggestions",
    response_model=list[ValidationSuggestion],
)
def get_validation_suggestions(
    task_id: str,
    hub: Path = Depends(require_hub),
) -> list[ValidationSuggestion]:
    if get_task(hub, task_id) is None:
        raise HTTPException(status_code=404, detail="task not found")
    return [ValidationSuggestion(**row) for row in suggest_validation(hub)]


@router.get("/{task_id}/validation/results", response_model=list[ValidationResult])
def get_validation_results(
    task_id: str,
    hub: Path = Depends(require_hub),
) -> list[ValidationResult]:
    if get_task(hub, task_id) is None:
        raise HTTPException(status_code=404, detail="task not found")
    return [ValidationResult(**row) for row in list_validation_results(hub, task_id)]


@router.post("/{task_id}/validation/replay/{result_id}")
def replay_validation_route(
    task_id: str,
    result_id: str,
    hub: Path = Depends(require_hub),
) -> dict[str, object]:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    previous = next(
        (row for row in list_validation_results(hub, task_id) if row.get("id") == result_id),
        None,
    )
    if previous is None:
        raise HTTPException(status_code=404, detail="validation result not found")
    command_id = str(previous.get("command_id") or "")
    try:
        results = run_validation(hub, task, command_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    current = results[-1] if results else None
    if current is None:
        raise HTTPException(status_code=400, detail="validation did not run")
    append_event(
        hub,
        LedgerEvent(
            type="task.validation.replay",
            subject=task.id,
            actor="human",
            data={
                "previous_id": result_id,
                "current_id": current["id"],
                "previous_status": previous.get("status"),
                "current_status": current.get("status"),
            },
        ),
    )
    return {
        "previous": previous,
        "current": current,
        "same_status": previous.get("status") == current.get("status"),
        "output_changed": previous.get("output") != current.get("output"),
    }


@router.post("/{task_id}/validation/run", response_model=list[ValidationResult])
def run_validation_route(
    task_id: str,
    payload: RunValidationRequest,
    hub: Path = Depends(require_hub),
) -> list[ValidationResult]:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    try:
        results = run_validation(hub, task, payload.command_id, payload.run_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return [ValidationResult(**row) for row in results]


@router.post("/{task_id}/capsule", response_model=CapsuleResponse)
def prepare_capsule(task_id: str, hub: Path = Depends(require_hub)) -> CapsuleResponse:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")

    project = load_project(hub)
    capsule = build_capsule(task, project)
    text = capsule_text(capsule, task, project, hub)
    save_capsule(hub, capsule, text)
    append_event(
        hub,
        LedgerEvent(
            type="capsule.created",
            subject=task.id,
            data={"capsule_id": capsule.id},
        ),
    )
    return CapsuleResponse(capsule=capsule, text=text)


@router.post("/{task_id}/explain", response_model=dict)
def explain_task(task_id: str, hub: Path = Depends(require_hub)) -> dict[str, str]:
    task = get_task(hub, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    latest = list_runs(hub, task_id, limit=1)
    run = latest[0] if latest else None

    lines = [
        "Ты — наставник Kova Hub. Объясни результат задачи простыми словами.",
        "Без жаргона и без обращения к внутренним ID. Пиши так, чтобы понял новичок.",
        "",
        f"Задача: {task.title}",
        f"Цель: {task.goal or 'не указана'}",
    ]
    if task.criteria:
        lines.append("Критерии готовности:")
        lines.extend(f"- {criterion.text}" for criterion in task.criteria)
    if run:
        lines.extend(
            [
                "",
                f"Последний запуск: {run.get('provider_name') or 'агент'} · {run.get('status')}",
            ]
        )
        changes = run.get("changes") or []
        if changes:
            lines.append("Изменённые файлы:")
            lines.extend(f"- {change.get('path')}" for change in changes[:12])
            if len(changes) > 12:
                lines.append(f"- … ещё {len(changes) - 12}")
        output = str(run.get("output") or run.get("error") or "").strip()
        if output:
            lines.extend(["", "Вывод агента (сокращённо):", output[:4000]])
    else:
        lines.extend(["", "Запусков агента ещё не было — объясни по брифу задачи."])
    lines.extend(
        [
            "",
            "Ответь по пунктам:",
            "1. Что изменилось или что уже готово.",
            "2. Зачем это сделано и как связано с целью.",
            "3. Что проверить руками перед приёмкой.",
            "4. Что можно улучшить дальше, без переписывания всего.",
        ]
    )
    append_event(
        hub,
        LedgerEvent(
            type="task.explained",
            subject=task.id,
            data={"run_id": run.get("id") if run else ""},
        ),
    )
    return {"text": "\n".join(lines)}


@router.post("/{task_id}/response", response_model=ImportResponseResult, status_code=201)
def import_response(
    task_id: str,
    payload: ImportResponseRequest,
    hub: Path = Depends(require_hub),
) -> ImportResponseResult:
    result = record_response(hub, task_id, payload.text)
    if result is None:
        raise HTTPException(status_code=404, detail="task not found")
    task, review, relative = result
    return ImportResponseResult(task=task, review=review, artifact_path=relative)
