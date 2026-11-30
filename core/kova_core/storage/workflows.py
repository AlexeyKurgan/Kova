"""Workflow library: built-in recipes plus project-local custom workflows.

A workflow is a recipe (steps, criteria, goal). Running it creates a Task
instance. Assets are outputs of tasks, not workflows.
"""
from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any

from ..domain.common import utc_now
from ..domain.enums import AgentMode, Engine, TaskType
from ..domain.ids import new_id
from ..domain.ledger import LedgerEvent
from ..domain.task import Criterion, Task, WorkflowStep as TaskWorkflowStep
from ..domain.workflow import Workflow, WorkflowStep
from ..storage.ledger import append_event
from ..storage.projects import load_project
from ..storage.tasks import save_task
from ..security.paths import resolve_inside

WORKFLOWS_DIR = "workflows"
WORKFLOW_ID = re.compile(r"^wf_[A-Za-z0-9_-]{1,64}$")

BUILTIN_WORKFLOWS: list[Workflow] = [
    Workflow(
        id="wf_character",
        name="Персонаж",
        description="Полный цикл персонажа: референсы, модель, UV, материалы, проверка и экспорт.",
        type=TaskType.model,
        goal="Создать игрового персонажа с чистым силуэтом, UV и материалами, готового к движку.",
        criteria=[
            "Силуэт читается на игровой дистанции",
            "≤ 30 000 треугольников",
            "UV без перекрытий",
            "Один набор материалов",
            "Проверка в Blender пройдена",
            "Экспорт в движок готов",
        ],
        steps=[
            WorkflowStep(title="Референсы", prompt="Собрать 3–5 референсов и зафиксировать стиль."),
            WorkflowStep(title="Блокинг", prompt="Собрать крупные формы и проверить пропорции."),
            WorkflowStep(title="Модель", prompt="Сделать финальную геометрию и чистую топологию."),
            WorkflowStep(title="UV и материалы", prompt="Развернуть UV и назначить материалы."),
            WorkflowStep(title="Проверка", prompt="Прогнать Blender QA, метрики и превью."),
            WorkflowStep(title="Экспорт", prompt="Подготовить FBX/GLB и импорт в движок."),
        ],
        tags=["character", "model"],
        builtin=True,
    ),
    Workflow(
        id="wf_weapon",
        name="Оружие",
        description="Стилизованное оружие с бюджетом, UV и игровым пивотом.",
        type=TaskType.model,
        goal="Сделать стилизованное оружие, готовое к игре и импорту в движок.",
        criteria=[
            "≤ 8 000 треугольников",
            "UV и один атлас",
            "Пивот в рукояти",
            "Проверка масштаба и осей",
            "Экспорт проверен",
        ],
        steps=[
            WorkflowStep(title="Форма", prompt="Собрать силуэт и крупные детали."),
            WorkflowStep(title="Детализация", prompt="Добавить фаски, крепления и мелкие элементы."),
            WorkflowStep(title="UV и текстуры", prompt="Развернуть UV и подготовить атлас."),
            WorkflowStep(title="Пивот и масштаб", prompt="Выставить пивот и игровой масштаб."),
            WorkflowStep(title="Экспорт", prompt="Экспортировать и проверить в движке."),
        ],
        tags=["weapon", "model"],
        builtin=True,
    ),
    Workflow(
        id="wf_hit_animation",
        name="Анимация удара",
        description="Игровая анимация удара с замахом, ударом и возвратом в стойку.",
        type=TaskType.animation,
        goal="Создать читаемую анимацию удара с корректным таймингом и возвратом в стойку.",
        criteria=[
            "Длительность 0.6–1.2 с",
            "Читаемый замах",
            "Возврат в стойку",
            "Loop/return pose проверен",
            "Экспорт в движок",
        ],
        steps=[
            WorkflowStep(title="Тайминг", prompt="Определить ключевые позы и длительность."),
            WorkflowStep(title="Анимация", prompt="Сделать замах, удар и возврат."),
            WorkflowStep(title="Полировка", prompt="Проверить кривые и вес."),
            WorkflowStep(title="Проверка", prompt="Отрендерить кадры и проверить позы."),
            WorkflowStep(title="Экспорт", prompt="Экспортировать в движок."),
        ],
        tags=["animation", "combat"],
        builtin=True,
    ),
    Workflow(
        id="wf_uv_fix",
        name="UV fix",
        description="Исправление UV-развёртки без потери текстуры.",
        type=TaskType.texture,
        engine=Engine.blender,
        goal="Исправить UV-развёртку: убрать перекрытия, растяжение и выходы за пределы.",
        criteria=["Нет UV вне 0..1", "Нет пересечений островов", "Текстура не растянута", "QA пройден"],
        steps=[
            WorkflowStep(title="Аудит UV", prompt="Найти перекрытия, растяжение и выходы за границы."),
            WorkflowStep(title="Развёртка", prompt="Переразвернуть проблемные части."),
            WorkflowStep(title="Текстура", prompt="Проверить текстуру после изменений."),
            WorkflowStep(title="Проверка", prompt="Прогнать QA и сохранить превью."),
        ],
        tags=["uv", "texture"],
        builtin=True,
    ),
    Workflow(
        id="wf_lod",
        name="LOD",
        description="LOD-цепочка с сохранением силуэта и бюджетов.",
        type=TaskType.model,
        engine=Engine.blender,
        goal="Подготовить LOD0/LOD1/LOD2 для игрового ассета.",
        criteria=["LOD0/LOD1/LOD2", "Силуэт сохраняется", "Бюджеты треугольников", "Экспорт проверен"],
        steps=[
            WorkflowStep(title="Бюджеты", prompt="Зафиксировать бюджеты для каждого LOD."),
            WorkflowStep(title="Упрощение", prompt="Сделать LOD1 и LOD2."),
            WorkflowStep(title="Проверка силуэта", prompt="Сравнить силуэты и материалы."),
            WorkflowStep(title="Экспорт", prompt="Экспортировать всю цепочку."),
        ],
        tags=["lod", "optimization"],
        builtin=True,
    ),
    Workflow(
        id="wf_vfx",
        name="VFX",
        description="Игровой эффект с бюджетом частиц и проверкой в плейтесте.",
        type=TaskType.effect,
        goal="Создать читаемый игровой эффект с контролируемым бюджетом.",
        criteria=["Бюджет частиц", "Длительность и loop", "Цвет и слои", "Плейтест без ошибок"],
        steps=[
            WorkflowStep(title="Референс", prompt="Определить стиль и слои эффекта."),
            WorkflowStep(title="Эффект", prompt="Собрать частицы и материалы."),
            WorkflowStep(title="Бюджет", prompt="Проверить количество частиц и овердро."),
            WorkflowStep(title="Плейтест", prompt="Проверить эффект в игре."),
        ],
        tags=["vfx", "effect"],
        builtin=True,
    ),
    Workflow(
        id="wf_code_feature",
        name="Кодовая фича",
        description="Небольшая фича с критериями, тестами и отчётом.",
        type=TaskType.code,
        goal="Реализовать небольшую фичу без регрессий, с тестами и отчётом.",
        criteria=["Код собирается", "Тесты проходят", "Нет лишних файлов", "Есть отчёт"],
        steps=[
            WorkflowStep(title="План", prompt="Разбить фичу на шаги и определить затронутые файлы."),
            WorkflowStep(title="Реализация", prompt="Внести изменения небольшими шагами."),
            WorkflowStep(title="Тесты", prompt="Добавить/обновить тесты и прогнать проверки."),
            WorkflowStep(title="Отчёт", prompt="Описать изменения, проверки и риски."),
        ],
        tags=["code", "feature"],
        builtin=True,
    ),
    Workflow(
        id="wf_refactor",
        name="Рефакторинг модуля",
        description="Безопасный рефакторинг: границы, тесты, поэтапные изменения.",
        type=TaskType.code,
        goal="Отрефакторить модуль без изменения поведения и с покрытием тестами.",
        criteria=["Поведение не изменилось", "Тесты проходят", "Нет дублирования", "Отчёт готов"],
        steps=[
            WorkflowStep(title="Границы", prompt="Определить ответственность модуля и зависимости."),
            WorkflowStep(title="Тесты", prompt="Зафиксировать текущее поведение тестами."),
            WorkflowStep(title="Рефакторинг", prompt="Менять код небольшими шагами."),
            WorkflowStep(title="Проверка", prompt="Прогнать тесты и сравнить поведение."),
        ],
        tags=["code", "refactor"],
        builtin=True,
    ),
    Workflow(
        id="wf_release",
        name="Релизный чеклист",
        description="Проверка сборки, версии, changelog и установщика.",
        type=TaskType.export,
        goal="Подготовить и проверить релиз проекта.",
        criteria=["Сборка проходит", "Версия обновлена", "Changelog готов", "Установщик проверен"],
        steps=[
            WorkflowStep(title="Сборка", prompt="Собрать проект и проверить артефакты."),
            WorkflowStep(title="Версия", prompt="Обновить версию и changelog."),
            WorkflowStep(title="Установка", prompt="Проверить установку на чистой машине."),
            WorkflowStep(title="Публикация", prompt="Опубликовать релиз и проверить ссылки."),
        ],
        tags=["release"],
        builtin=True,
    ),
]

BUILTIN_BY_ID = {workflow.id: workflow for workflow in BUILTIN_WORKFLOWS}


class WorkflowError(ValueError):
    pass


def _directory(hub: Path) -> Path:
    return hub / WORKFLOWS_DIR


def _path(hub: Path, workflow_id: str) -> Path:
    if not WORKFLOW_ID.match(workflow_id or ""):
        raise WorkflowError("invalid workflow id")
    return resolve_inside(hub, Path(WORKFLOWS_DIR) / f"{workflow_id}.json")


def _custom(hub: Path) -> list[Workflow]:
    directory = _directory(hub)
    if not directory.is_dir():
        return []
    rows: list[Workflow] = []
    for path in directory.glob("*.json"):
        try:
            workflow = Workflow.model_validate_json(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        workflow.builtin = False
        rows.append(workflow)
    rows.sort(key=lambda workflow: workflow.updated_at, reverse=True)
    return rows


def list_workflows(hub: Path) -> list[Workflow]:
    return _custom(hub) + list(BUILTIN_WORKFLOWS)


def get_workflow(hub: Path, workflow_id: str) -> Workflow | None:
    if workflow_id in BUILTIN_BY_ID:
        return BUILTIN_BY_ID[workflow_id]
    try:
        path = _path(hub, workflow_id)
    except WorkflowError:
        return None
    if not path.is_file():
        return None
    try:
        workflow = Workflow.model_validate_json(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    workflow.builtin = False
    return workflow


def _clean_list(values: Any, limit: int = 100) -> list[str]:
    if not isinstance(values, list):
        return []
    rows: list[str] = []
    for value in values[:limit]:
        text = str(value).strip()
        if text:
            rows.append(text[:500])
    return rows


def save_workflow(hub: Path, payload: dict[str, Any]) -> Workflow:
    workflow_id = str(payload.get("id") or "").strip()
    if workflow_id in BUILTIN_BY_ID:
        raise WorkflowError("built-in workflows are read-only; duplicate it first")
    existing = get_workflow(hub, workflow_id) if workflow_id else None
    name = str(payload.get("name") or "").strip()[:160]
    if not name:
        raise WorkflowError("workflow name is required")
    try:
        engine = Engine(str(payload.get("engine") or "generic"))
        task_type = TaskType(str(payload.get("type") or "model"))
    except ValueError as exc:
        raise WorkflowError("unsupported engine or task type") from exc

    steps: list[WorkflowStep] = []
    raw_steps = payload.get("steps")
    if isinstance(raw_steps, list):
        for item in raw_steps[:30]:
            if isinstance(item, dict):
                title = str(item.get("title") or "").strip()[:160]
                prompt = str(item.get("prompt") or "").strip()[:1000]
            else:
                title = str(item).strip()[:160]
                prompt = ""
            if title:
                steps.append(WorkflowStep(title=title, prompt=prompt))

    if existing is None:
        workflow_id = new_id("wf")
        workflow = Workflow(
            id=workflow_id,
            name=name,
            description=str(payload.get("description") or "").strip()[:2000],
            engine=engine,
            type=task_type,
            goal=str(payload.get("goal") or "").strip()[:4000],
            criteria=_clean_list(payload.get("criteria")),
            constraints=_clean_list(payload.get("constraints")),
            skills=_clean_list(payload.get("skills"), 30),
            steps=steps,
            tags=_clean_list(payload.get("tags"), 30),
            builtin=False,
        )
    else:
        workflow = existing
        workflow.name = name
        workflow.description = str(payload.get("description") or "").strip()[:2000]
        workflow.engine = engine
        workflow.type = task_type
        workflow.goal = str(payload.get("goal") or "").strip()[:4000]
        workflow.criteria = _clean_list(payload.get("criteria"))
        workflow.constraints = _clean_list(payload.get("constraints"))
        workflow.skills = _clean_list(payload.get("skills"), 30)
        workflow.steps = steps
        workflow.tags = _clean_list(payload.get("tags"), 30)
        workflow.updated_at = utc_now()

    path = _path(hub, workflow.id)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.tmp")
    temporary.write_text(workflow.model_dump_json(indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, path)
    return workflow


def duplicate_workflow(hub: Path, workflow_id: str) -> Workflow:
    source = get_workflow(hub, workflow_id)
    if source is None:
        raise WorkflowError("workflow not found")
    return save_workflow(
        hub,
        {
            "name": f"{source.name} (копия)"[:160],
            "description": source.description,
            "engine": source.engine.value,
            "type": source.type.value,
            "goal": source.goal,
            "criteria": list(source.criteria),
            "constraints": list(source.constraints),
            "skills": list(source.skills),
            "steps": [step.model_dump() for step in source.steps],
            "tags": list(source.tags),
        },
    )


def delete_workflow(hub: Path, workflow_id: str) -> bool:
    if workflow_id in BUILTIN_BY_ID:
        raise WorkflowError("built-in workflows cannot be deleted")
    path = _path(hub, workflow_id)
    if not path.is_file():
        return False
    path.unlink()
    return True


def create_task_from_workflow(
    hub: Path,
    workflow: Workflow,
    title: str = "",
) -> Task:
    project = load_project(hub)
    if workflow.type in {TaskType.design, TaskType.document}:
        engine = Engine.generic
    else:
        engine = workflow.engine if workflow.engine is not Engine.generic else project.engine
    task_title = title.strip()[:200] or workflow.name
    task = Task(
        title=task_title,
        type=workflow.type,
        engine=engine,
        goal=workflow.goal or workflow.description,
        criteria=[Criterion(text=text) for text in workflow.criteria],
        constraints=list(workflow.constraints),
        tags=list(dict.fromkeys([*workflow.tags, "workflow"])),
        mode=AgentMode.clipboard,
        skills=[],
        workflow=[
            TaskWorkflowStep(title=step.title, prompt=step.prompt) for step in workflow.steps
        ],
        next_step=workflow.steps[0].title if workflow.steps else "",
    )
    saved = save_task(hub, task)
    append_event(
        hub,
        LedgerEvent(
            type="workflow.task_created",
            subject=saved.id,
            data={"workflow_id": workflow.id, "workflow": workflow.name},
        ),
    )
    return saved
