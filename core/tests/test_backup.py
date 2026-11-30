from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_project_backup_archive(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    (game / "docs").mkdir(parents=True)
    (game / "docs" / "GDD.md").write_text("# GDD\n", encoding="utf-8")
    opened = client.post("/project/open", json={"path": str(game), "name": "Backup"})
    assert opened.status_code == 200

    target = tmp_path / "backup.kovaproj"
    response = client.post("/project/backup", json={"target": str(target)})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["files"] >= 2
    assert result["bytes"] > 0
    assert target.is_file()
    assert target.read_bytes()[:2] == b"PK"


def test_project_isolation_update(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})

    updated = client.patch("/project", json={"isolation": "sandbox"})
    assert updated.status_code == 200
    assert updated.json()["project"]["isolation"] == "sandbox"
    fetched = client.get("/project")
    assert fetched.json()["project"]["isolation"] == "sandbox"
