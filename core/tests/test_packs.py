from pathlib import Path

from fastapi.testclient import TestClient

from kova_core import pack_library
from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_builtin_packs_are_discovered() -> None:
    packs = pack_library.discover_packs()
    expected = {
        "web-core",
        "storefront",
        "security",
        "godot",
        "unity",
        "unreal",
        "roblox",
        "blender-game-art",
        "definition-of-done",
        "module-planning",
    }
    assert expected <= set(packs)
    assert packs["unity"]["beta"] is True
    assert packs["unreal"]["beta"] is True
    assert packs["unreal"]["hidden"] is True
    assert packs["storefront"]["files"]["tasks"]
    assert packs["godot"]["files"]["skills"]


def test_enable_disable_and_context(tmp_path: Path) -> None:
    hub = tmp_path / ".hub"
    hub.mkdir()
    enabled = pack_library.set_pack_enabled(hub, "storefront", True)
    assert enabled["enabled"] is True
    pack_library.set_pack_enabled(hub, "security", True)
    context = pack_library.context_text(hub)
    assert "Storefront" in context
    assert "skills/storefront-domain/SKILL.md" in context
    assert "Security Review" in context
    disabled = pack_library.set_pack_enabled(hub, "storefront", False)
    assert disabled["enabled"] is False
    context = pack_library.context_text(hub)
    assert "Storefront" not in context
    assert "Security Review" in context
    try:
        pack_library.set_pack_enabled(hub, "missing", True)
    except FileNotFoundError:
        pass
    else:
        raise AssertionError("missing pack should fail")


def test_packs_api_and_file_reader(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    rows = client.get("/packs").json()
    assert any(row["id"] == "godot" for row in rows)
    enabled = client.post("/packs/godot/enable")
    assert enabled.status_code == 200, enabled.text
    assert enabled.json()["enabled"] is True
    listing = client.get("/packs").json()
    godot = next(row for row in listing if row["id"] == "godot")
    assert godot["enabled"] is True
    detail = client.get("/packs/godot").json()
    assert "Godot" in detail["readme"]
    content = client.get(
        "/packs/godot/file",
        params={"path": "skills/godot-architecture/SKILL.md"},
    )
    assert content.status_code == 200
    assert "typed GDScript" in content.json()["text"]
    missing = client.get("/packs/godot/file", params={"path": "../pack.json"})
    assert missing.status_code in {400, 404}
    disabled = client.post("/packs/godot/disable")
    assert disabled.status_code == 200
    assert disabled.json()["enabled"] is False
    templates = client.get("/packs/templates/tasks").json()
    assert templates == []
    client.post("/packs/godot/enable")
    templates = client.get("/packs/templates/tasks").json()
    godot_template = next(row for row in templates if row["pack_id"] == "godot")
    assert "scenes/" in godot_template["boundaries"]
    workflows = client.get("/packs/templates/workflows").json()
    assert any(
        row["pack_id"] == "godot" and row["path"].endswith("game-feature.md")
        for row in workflows
    )

    skills = client.get("/skills").json()
    godot = next(row for row in skills if row["name"] == "Godot architecture")
    assert godot["source"] == "pack"
    detail = client.get(f"/skills/{godot['id']}").json()
    assert "typed GDScript" in detail["content"]
    task = client.post(
        "/tasks",
        json={"title": "Scene task", "skills": [godot["id"]]},
    )
    assert task.status_code == 201, task.text
    assert task.json()["skills"] == [godot["id"]]
    client.post("/packs/godot/disable")
    assert all(
        row["name"] != "Godot architecture" for row in client.get("/skills").json()
    )
