from datetime import timedelta
from pathlib import Path

from kova_core.domain.common import utc_now
from kova_core.domain.enums import TaskStatus
from kova_core.domain.task import Task
from kova_core.storage.tasks import get_task, list_tasks, save_task, task_file


def make_hub(tmp_path: Path) -> Path:
    hub = tmp_path / ".hub"
    (hub / "tasks" / "active").mkdir(parents=True)
    return hub


def test_save_task_removes_old_folder_copy(tmp_path: Path) -> None:
    hub = make_hub(tmp_path)
    task = Task(title="Move me")
    save_task(hub, task)

    active = task_file(hub, "active", task.id)
    assert active.is_file()

    task.status = TaskStatus.done
    save_task(hub, task)

    assert not active.exists()
    done = task_file(hub, "done", task.id)
    assert done.is_file()
    rows = list_tasks(hub)
    assert len(rows) == 1
    assert rows[0].status is TaskStatus.done


def test_list_and_get_prefer_newest_duplicate(tmp_path: Path) -> None:
    hub = make_hub(tmp_path)
    task = Task(title="Duplicate")
    task.updated_at = utc_now() - timedelta(minutes=5)
    active = task_file(hub, "active", task.id)
    active.write_text(task.model_dump_json(indent=2) + "\n", encoding="utf-8")

    task.status = TaskStatus.done
    task.touch()
    done = task_file(hub, "done", task.id)
    done.parent.mkdir(parents=True, exist_ok=True)
    done.write_text(task.model_dump_json(indent=2) + "\n", encoding="utf-8")

    rows = list_tasks(hub)
    assert len(rows) == 1
    assert rows[0].status is TaskStatus.done
    loaded = get_task(hub, task.id)
    assert loaded is not None
    assert loaded.status is TaskStatus.done
