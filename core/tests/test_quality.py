from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app
from kova_core import quality
from kova_core.domain.task import ArtifactRef
from kova_core.storage.projects import read_active_hub
from kova_core.storage.tasks import get_task, save_task


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_quality_gates_document_and_missing_file(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    (game / "docs").mkdir(parents=True)
    client.post("/project/open", json={"path": str(game)})
    document = game / "docs" / "ARCHITECTURE.md"
    document.write_text("# Architecture\n", encoding="utf-8")

    task = client.post(
        "/tasks",
        json={"title": "Architecture", "type": "document"},
    ).json()
    hub = read_active_hub()
    assert hub is not None
    row = get_task(hub, task["id"])
    assert row is not None
    row.artifacts.append(ArtifactRef(kind="document", path="docs/ARCHITECTURE.md"))
    save_task(hub, row)

    report = client.get(f"/quality?task_id={task['id']}").json()
    assert report["status"] == "warning"
    assert any(
        item["path"] == "docs/ARCHITECTURE.md" and item["exists"]
        for item in report["artifacts"]
    )
    document_gate = next(gate for gate in report["gates"] if gate["id"] == "expectation")
    assert document_gate["status"] == "passed"

    document.unlink()
    failed = client.post(f"/quality/run?task_id={task['id']}").json()
    assert failed["status"] == "failed"
    files_gate = next(gate for gate in failed["gates"] if gate["id"] == "files")
    assert files_gate["status"] == "failed"
    document_gate = next(gate for gate in failed["gates"] if gate["id"] == "expectation")
    assert document_gate["status"] == "failed"


def test_quality_blocks_accept_until_forced(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    task = client.post(
        "/tasks",
        json={"title": "Design doc", "type": "document"},
    ).json()
    imported = client.post(
        f"/tasks/{task['id']}/response",
        json={"text": "Черновик результата"},
    )
    assert imported.status_code == 201
    review = imported.json()["review"]

    current = next(row for row in client.get("/tasks").json() if row["id"] == task["id"])
    for item in current["definition"]:
        client.patch(
            f"/tasks/{task['id']}/definition/{item['id']}",
            json={"done": True},
        )
    report = client.post(f"/quality/run?task_id={task['id']}").json()
    assert report["status"] == "failed"
    document_gate = next(gate for gate in report["gates"] if gate["id"] == "expectation")
    assert document_gate["status"] == "failed"

    blocked = client.post(f"/review/{review['id']}/accept")
    assert blocked.status_code == 409
    assert "Quality gates" in blocked.json()["detail"]

    accepted = client.post(f"/review/{review['id']}/accept?force=true")
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "accepted"


def test_quality_collects_run_changes(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    (game / "src").mkdir(parents=True)
    source = game / "src" / "main.py"
    source.write_text("print('ok')\n", encoding="utf-8")
    client.post("/project/open", json={"path": str(game)})
    task = client.post(
        "/tasks",
        json={"title": "Code task", "type": "code"},
    ).json()
    hub = read_active_hub()
    assert hub is not None
    row = get_task(hub, task["id"])
    assert row is not None
    run = {
        "id": "run_quality_test",
        "status": "succeeded",
        "changes": [{"path": "src/main.py", "status": "added", "size": 11}],
        "snapshot_id": "snap_test",
    }
    report = quality.after_run(hub, row, run)
    assert report["run_id"] == "run_quality_test"
    assert report["status"] == "passed"
    assert any(item["path"] == "src/main.py" for item in report["artifacts"])
    code_gate = next(gate for gate in report["gates"] if gate["id"] == "expectation")
    assert code_gate["status"] == "passed"
    stored = quality.load_report(hub, task["id"])
    assert stored is not None
    assert stored["counts"]["artifacts"] == 1
