from pathlib import Path

from ..domain.autopilot import AutopilotState
from ..domain.common import utc_now
from ..security.paths import resolve_inside


def autopilot_file(hub: Path) -> Path:
    return resolve_inside(hub, Path(".local") / "autopilot.json")


def load_autopilot(hub: Path) -> AutopilotState:
    path = autopilot_file(hub)
    if not path.is_file():
        return AutopilotState()
    try:
        return AutopilotState.model_validate_json(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return AutopilotState()


def save_autopilot(hub: Path, state: AutopilotState) -> AutopilotState:
    state.updated_at = utc_now()
    path = autopilot_file(hub)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(state.model_dump_json(indent=2) + "\n", encoding="utf-8")
    return state
