from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_project_brief_roundtrip(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "engine": "web"})

    empty = client.get("/project/brief")
    assert empty.status_code == 200
    assert empty.json()["exists"] is False

    saved = client.put(
        "/project/brief",
        json={
            "vision": "A small cosmetics store",
            "audience": "Local brands",
            "problem": "Orders live in DMs",
            "mvp": ["Catalog", "Cart", "Checkout"],
            "later": ["Loyalty"],
            "never": ["Marketplace"],
            "success": ["First paid order"],
            "features": [
                {
                    "title": "Catalog",
                    "description": "Categories and product pages",
                    "priority": "mvp",
                }
            ],
        },
    )
    assert saved.status_code == 200, saved.text
    brief = saved.json()["brief"]
    assert brief["vision"] == "A small cosmetics store"
    assert brief["features"][0]["title"] == "Catalog"
    assert Path(saved.json()["path"]).is_file()

    loaded = client.get("/project/brief").json()
    assert loaded["exists"] is True
    assert loaded["brief"]["mvp"] == ["Catalog", "Cart", "Checkout"]
