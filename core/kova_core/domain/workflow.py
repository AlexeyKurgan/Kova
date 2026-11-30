from datetime import datetime

from pydantic import Field

from .common import DomainModel, utc_now
from .enums import Engine, TaskType
from .ids import new_id


class WorkflowStep(DomainModel):
    title: str
    prompt: str = ""


class Workflow(DomainModel):
    """Reusable process: a recipe that can spawn a task with steps and criteria."""

    id: str = Field(default_factory=lambda: new_id("wf"))
    name: str
    description: str = ""
    engine: Engine = Engine.generic
    type: TaskType = TaskType.model
    goal: str = ""
    criteria: list[str] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    steps: list[WorkflowStep] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    builtin: bool = False
    package_id: str = ""
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)
