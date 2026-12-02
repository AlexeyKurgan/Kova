from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kova_core.api.server import create_app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    game = tmp_path / "game"
    game.mkdir()
    app_client = TestClient(create_app())
    assert app_client.post("/project/open", json={"path": str(game)}).status_code == 200
    return app_client


def test_memory_search_finds_tasks_and_assets(client: TestClient, tmp_path: Path) -> None:
    task = client.post(
        "/tasks",
        json={
            "title": "Уникальный поиск памяти",
            "goal": "Найти задачу по слову quasarmemory",
            "status": "ready",
        },
    )
    assert task.status_code == 201, task.text
    task_id = task.json()["id"]

    model = tmp_path / "quasarmodel.fbx"
    model.write_text("fake fbx", encoding="utf-8")
    asset = client.post(
        "/assets/import",
        json={"path": str(model), "name": "Quasar Blade", "type": "model", "engine": "roblox"},
    )
    assert asset.status_code == 201, asset.text
    asset_id = asset.json()["id"]

    found = client.get("/memory/search", params={"q": "quasarmemory"})
    assert found.status_code == 200, found.text
    payload = found.json()
    assert payload["total"] >= 1
    assert payload["timeline"]["granularity"] == "day"
    assert len(payload["timeline"]["buckets"]) == 14
    assert any(row["id"] == task_id for row in payload["groups"]["tasks"])

    found_asset = client.get("/memory/search", params={"q": "quasar"})
    assert any(row["id"] == asset_id for row in found_asset.json()["groups"]["assets"])

    semantic_task = client.post(
        "/tasks",
        json={
            "title": "Сундук",
            "goal": "Исправить pivot у модели",
            "status": "ready",
        },
    ).json()
    pivot = client.get("/memory/search", params={"q": "пивот"}).json()
    assert any(row["id"] == semantic_task["id"] for row in pivot["groups"]["tasks"])
    assert pivot["total"] >= 1

    material_task = client.post(
        "/tasks",
        json={"title": "Steel material", "goal": "Проверить material на сундуке"},
    ).json()
    material = client.get("/memory/search", params={"q": "где используется материал"}).json()
    assert any(row["id"] == material_task["id"] for row in material["groups"]["tasks"])
    assert any(row["score"] > 0 for items in material["groups"].values() for row in items)

    empty = client.get("/memory/search", params={"q": "no-such-token-xyz"})
    assert empty.status_code == 200
    assert empty.json()["total"] == 0

    monthly = client.get("/memory/search", params={"granularity": "month"}).json()
    assert monthly["timeline"]["granularity"] == "month"
    assert len(monthly["timeline"]["buckets"]) == 12
    yearly = client.get("/memory/search", params={"granularity": "year"}).json()
    assert len(yearly["timeline"]["buckets"]) == 5


def test_memory_empty_query_returns_recent(client: TestClient) -> None:
    client.post("/tasks", json={"title": "Недавняя задача"})
    payload = client.get("/memory/search").json()
    assert payload["total"] >= 0
    assert payload["groups"]["tasks"]


def test_memory_uses_sqlite_index(client: TestClient, tmp_path: Path) -> None:
    import sqlite3

    game = tmp_path / "game"
    client.post("/tasks", json={"title": "Indexed memory task", "goal": "fts body"})
    first = client.get("/memory/search", params={"q": "indexed"}).json()
    assert first["total"] >= 1
    index = game / ".hub" / ".local" / "search.sqlite3"
    assert index.is_file()
    with sqlite3.connect(index) as connection:
        before = connection.execute("SELECT COUNT(*) FROM docs").fetchone()[0]
    assert before >= 1

    client.post("/tasks", json={"title": "Second indexed task", "goal": "more fts"})
    second = client.get("/memory/search", params={"q": "second"}).json()
    assert second["total"] >= 1
    with sqlite3.connect(index) as connection:
        after = connection.execute("SELECT COUNT(*) FROM docs").fetchone()[0]
    assert after > before


def test_memory_brief_english(client: TestClient) -> None:
    client.post("/tasks", json={"title": "English brief task", "goal": "Check brief"})
    data = client.get(
        "/memory/project",
        headers={"X-Kova-Language": "en"},
    ).json()
    assert data["brief"].startswith("# Project Brief")
    assert "## State" in data["brief"]
    assert "## Modules" in data["brief"]

def test_memory_brief_ukrainian(client: TestClient) -> None:
    client.post("/tasks", json={"title": "Ukrainian brief task", "goal": "Check brief"})
    data = client.get(
        "/memory/project",
        headers={"X-Kova-Language": "uk"},
    ).json()
    assert data["brief"].startswith("# Бриф проєкту")
    assert "## Стан" in data["brief"]
    assert "## Модулі" in data["brief"]
