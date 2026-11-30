import json
import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.agents import events
from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("KOVA_LOCAL_DATA_DIR", str(tmp_path / "cache"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_event_bus_wakes_subscribers() -> None:
    subscriber = events.subscribe("run_test_bus")
    try:
        events.publish("run_test_bus", immediate=True)
        assert subscriber.get(timeout=2) == "run_test_bus"
    finally:
        events.unsubscribe("run_test_bus", subscriber)


def test_run_events_stream_sends_snapshots(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    provider = client.post(
        "/providers",
        json={
            "name": "Canvas Echo",
            "command": sys.executable,
            "args": ["-c", "print('CANVAS OK')"],
            "set_default": True,
        },
    ).json()
    project_dir = tmp_path / "canvas"
    project_dir.mkdir()
    client.post("/project/open", json={"path": str(project_dir), "engine": "blender"})
    task = client.post("/tasks", json={"title": "Canvas SSE"}).json()
    started = client.post(
        "/ai/runs",
        json={"task_id": task["id"], "provider": provider["id"], "snapshot": False},
    )
    assert started.status_code == 201, started.text
    run_id = started.json()["id"]

    seen = []
    deadline = time.time() + 15
    with client.stream("GET", f"/ai/runs/{run_id}/events") as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        for line in response.iter_lines():
            if time.time() > deadline:
                break
            if not line.startswith("data: "):
                continue
            payload = json.loads(line[6:])
            if payload.get("type") != "run":
                continue
            seen.append(payload["run"]["status"])
            if payload["run"]["status"] in {
                "succeeded",
                "failed",
                "cancelled",
                "interrupted",
            }:
                break
    assert seen, "no run snapshots received"
    assert seen[-1] == "succeeded", seen
