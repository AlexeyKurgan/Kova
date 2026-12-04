from datetime import datetime

from pydantic import Field

from .common import DomainModel, utc_now
from .ids import new_id


class AutopilotEntry(DomainModel):
    task_id: str
    task_title: str
    status: str = "queued"
    rounds: int = 0
    run_id: str = ""
    review_id: str = ""
    message: str = ""


class AutopilotConfig(DomainModel):
    enabled: bool = False
    start_at: str = "09:00"
    module: str = ""
    implementer_provider: str = ""
    implementer_model: str = ""
    reviewer_provider: str = ""
    reviewer_model: str = ""
    planner_provider: str = ""
    planner_model: str = ""
    max_rounds: int = Field(default=2, ge=1, le=3)


class AutopilotRun(DomainModel):
    id: str = Field(default_factory=lambda: new_id("autopilot"))
    status: str = "queued"
    module: str = ""
    started_at: datetime | None = None
    finished_at: datetime | None = None
    entries: list[AutopilotEntry] = Field(default_factory=list)
    current_index: int = 0
    error: str = ""


class AutopilotState(DomainModel):
    config: AutopilotConfig = Field(default_factory=AutopilotConfig)
    run: AutopilotRun | None = None
    updated_at: datetime = Field(default_factory=utc_now)
