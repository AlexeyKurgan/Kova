from pathlib import Path

from fastapi.testclient import TestClient

from kova_core import project_profile
from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_profile_is_project_defined_and_stack_agnostic(tmp_path: Path) -> None:
    hub = tmp_path / ".hub"
    hub.mkdir()
    empty = project_profile.load_profile(hub)
    assert empty["kind"] == "other"
    assert empty["stack"] == {}
    saved = project_profile.save_profile(
        hub,
        {
            "kind": "ecommerce",
            "summary": "A small storefront with a custom admin.",
            "stack": {
                "framework": "Next.js",
                "database": "Postgres",
                "cms": "Payload",
                "payments": "provider-tbd",
            },
            "packs": ["storefront", "security"],
            "validation": {"lint": "npm run lint", "build": "npm run build"},
        },
    )
    assert saved["kind"] == "ecommerce"
    assert saved["stack"]["cms"] == "Payload"
    assert saved["packs"] == ["storefront", "security"]
    text = project_profile.context_text(hub)
    assert "Профиль проекта" in text
    assert "framework=Next.js" in text
    assert "storefront" in text
    assert "npm run build" in text


def test_profile_api_roundtrip(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    empty = client.get("/project-profile").json()
    assert empty["exists"] is False
    saved = client.put(
        "/project-profile",
        json={
            "kind": "game",
            "summary": "A 2D platformer.",
            "stack": {"engine": "Godot", "language": "GDScript"},
            "packs": ["godot"],
            "validation": {"smoke": "godot --headless --path . --quit"},
        },
    )
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert body["exists"] is True
    assert body["profile"]["stack"]["engine"] == "Godot"
    assert body["profile"]["packs"] == ["godot"]
    assert (game / ".hub" / "project-profile.json").is_file()
    loaded = client.get("/project-profile").json()
    assert loaded["profile"]["summary"] == "A 2D platformer."
    assert "other" in loaded["kinds"]
    assert "game" in loaded["kinds"]

    # The profile form no longer edits packs directly; an omitted packs field
    # must keep the packs managed by the Content packs card.
    partial = client.put(
        "/project-profile",
        json={
            "kind": "game",
            "summary": "A 2D platformer with a new summary.",
            "stack": {"engine": "Godot"},
            "validation": {"smoke": "godot --headless --path . --quit"},
        },
    )
    assert partial.status_code == 200, partial.text
    assert partial.json()["profile"]["packs"] == ["godot"]
