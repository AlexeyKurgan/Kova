from pathlib import Path

from fastapi.testclient import TestClient

from kova_core import decisions
from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_decision_log_is_append_only_and_readable(tmp_path: Path) -> None:
    hub = tmp_path / ".hub"
    hub.mkdir()
    first = decisions.append_decision(
        hub,
        "Use Payload for admin",
        context="We need a content admin for products and media.",
        decision="Next.js + Payload, commerce stays custom.",
        consequences="Admin auth is separate from customer auth.",
    )
    assert first["title"] == "Use Payload for admin"
    second = decisions.append_decision(
        hub,
        "No Prisma next to Payload",
        decision="Use Payload's database adapter for content tables.",
    )
    text = decisions.decisions_text(hub)
    assert "Use Payload for admin" in text
    assert "No Prisma next to Payload" in text
    rows = decisions.list_decisions(hub)
    assert rows[0]["title"] == "No Prisma next to Payload"
    assert len(rows) == 2
    prompt = decisions.context_text(hub)
    assert "Журнал решений" in prompt
    assert "Payload" in prompt
    assert second["path"].endswith("decisions.md")


def test_decision_api_roundtrip(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    empty = client.get("/decisions").json()
    assert empty["exists"] is False
    created = client.post(
        "/decisions",
        json={
            "title": "Godot first",
            "context": "The first game is 2D.",
            "decision": "Use Godot 4 and typed GDScript.",
            "consequences": "Scenes stay text-based and reviewable.",
        },
    )
    assert created.status_code == 201, created.text
    listing = client.get("/decisions").json()
    assert listing["exists"] is True
    assert listing["decisions"][0]["title"] == "Godot first"
    assert "typed GDScript" in listing["text"]
    assert (game / ".hub" / "decisions.md").is_file()
    invalid = client.post("/decisions", json={"title": "   "})
    assert invalid.status_code == 422
