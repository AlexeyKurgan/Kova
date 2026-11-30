from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app
from kova_core.storage.workflows import BUILTIN_WORKFLOWS


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("KOVA_LOCAL_DATA_DIR", str(tmp_path / "cache"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def create_project(client: TestClient, tmp_path: Path) -> dict:
    parent = tmp_path / "projects"
    parent.mkdir()
    response = client.post(
        "/projects",
        json={"name": "Workflow Game", "engine": "godot", "parent": str(parent)},
    )
    assert response.status_code == 201, response.text
    project_id = response.json()["id"]
    opened = client.post(f"/projects/{project_id}/open")
    assert opened.status_code == 200, opened.text
    return opened.json()


def test_builtin_workflows_are_available(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    create_project(client, tmp_path)
    rows = client.get("/workflows")
    assert rows.status_code == 200, rows.text
    data = rows.json()
    assert len(data) == len(BUILTIN_WORKFLOWS)
    character = next(row for row in data if row["id"] == "wf_character")
    assert character["builtin"] is True
    assert character["steps"]
    assert character["criteria"]


def test_custom_workflow_crud_and_duplicate(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    create_project(client, tmp_path)
    created = client.post(
        "/workflows",
        json={
            "name": "Boss arena",
            "description": "Boss arena pipeline",
            "engine": "unity",
            "type": "level",
            "goal": "Build a boss arena",
            "criteria": ["Playable", "Checks pass"],
            "steps": [
                {"title": "Blockout", "prompt": "Build the blockout"},
                {"title": "Lighting", "prompt": "Light the arena"},
            ],
            "tags": ["boss"],
        },
    )
    assert created.status_code == 201, created.text
    workflow = created.json()
    assert workflow["builtin"] is False
    assert len(workflow["steps"]) == 2

    updated = client.put(
        f"/workflows/{workflow['id']}",
        json={
            "name": "Boss arena v2",
            "engine": "unity",
            "type": "level",
            "goal": "Build a boss arena",
            "criteria": ["Playable"],
            "steps": [{"title": "Blockout", "prompt": "Build the blockout"}],
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["name"] == "Boss arena v2"

    duplicated = client.post(f"/workflows/{workflow['id']}/duplicate")
    assert duplicated.status_code == 201, duplicated.text
    copy = duplicated.json()
    assert copy["id"] != workflow["id"]
    assert copy["name"].endswith("(копия)")

    assert client.delete(f"/workflows/{workflow['id']}").status_code == 204
    assert client.delete(f"/workflows/{copy['id']}").status_code == 204
    assert client.delete(f"/workflows/{workflow['id']}").status_code == 404


def test_builtin_workflow_is_read_only(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    create_project(client, tmp_path)
    response = client.put(
        "/workflows/wf_character",
        json={"name": "Changed", "engine": "godot", "type": "model"},
    )
    assert response.status_code == 400
    assert client.delete("/workflows/wf_character").status_code == 400
    duplicated = client.post("/workflows/wf_character/duplicate")
    assert duplicated.status_code == 201
    assert duplicated.json()["builtin"] is False


def test_task_from_workflow_uses_project_engine(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    create_project(client, tmp_path)
    response = client.post(
        "/workflows/wf_character/task",
        json={"title": "Hero model"},
    )
    assert response.status_code == 201, response.text
    task = response.json()
    assert task["title"] == "Hero model"
    assert task["engine"] == "godot"
    assert task["type"] == "model"
    assert task["workflow"]
    assert task["workflow"][0]["title"] == "Референсы"
    assert task["criteria"]
    assert task["next_step"] == "Референсы"
    assert "workflow" in task["tags"]

    tasks = client.get("/tasks").json()
    assert any(item["id"] == task["id"] for item in tasks)
