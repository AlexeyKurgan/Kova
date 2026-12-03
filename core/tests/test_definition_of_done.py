from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def close_all(client: TestClient, task_id: str) -> None:
    current = next(row for row in client.get("/tasks").json() if row["id"] == task_id)
    for item in current["definition"]:
        response = client.patch(
            f"/tasks/{task_id}/definition/{item['id']}",
            json={"done": True},
        )
        assert response.status_code == 200, response.text
    summary = client.get(f"/tasks/{task_id}/definition").json()["item"]
    assert summary["complete"] is True


def test_task_gets_type_specific_definition(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    code = client.post(
        "/tasks",
        json={"title": "Auth", "type": "code"},
    ).json()
    assert code["definition"]
    assert all(item["template"] == "code" for item in code["definition"])
    model = client.post(
        "/tasks",
        json={"title": "Chest", "type": "model"},
    ).json()
    assert any("треугольников" in item["text"] for item in model["definition"])
    summary = client.get(f"/tasks/{code['id']}/definition").json()["item"]
    assert summary["total"] == len(code["definition"])
    assert summary["complete"] is False
    capsule = client.post(f"/tasks/{code['id']}/capsule").json()["text"]
    assert "Definition of Done" in capsule
    assert code["definition"][0]["text"] in capsule
    changed = client.post(
        f"/tasks/{code['id']}/definition/apply",
        json={"template": "document"},
    )
    assert changed.status_code == 200
    assert all(item["template"] == "document" for item in changed.json()["definition"])


def test_review_is_blocked_until_definition_is_closed(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    task = client.post("/tasks", json={"title": "Auth", "type": "code"}).json()
    imported = client.post(
        f"/tasks/{task['id']}/response",
        json={"text": "Implemented auth"},
    ).json()
    review_id = imported["review"]["id"]
    blocked = client.post(f"/review/{review_id}/accept")
    assert blocked.status_code == 409
    assert "Definition of Done" in blocked.json()["detail"]
    close_all(client, task["id"])
    accepted = client.post(f"/review/{review_id}/accept")
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"


def test_force_accept_bypasses_definition(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    task = client.post("/tasks", json={"title": "Hotfix", "type": "code"}).json()
    imported = client.post(
        f"/tasks/{task['id']}/response",
        json={"text": "Hotfix result"},
    ).json()
    accepted = client.post(f"/review/{imported['review']['id']}/accept?force=true")
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"
