from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_readiness_for_node_project(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "web"
    game.mkdir()
    (game / "package.json").write_text(
        '{"name":"shop","version":"1.0.0","scripts":{"dev":"next dev","build":"next build"},'
        '"dependencies":{"next":"15.0.0","react":"19.0.0"}}',
        encoding="utf-8",
    )
    (game / "package-lock.json").write_text("{}", encoding="utf-8")
    client.post("/project/open", json={"path": str(game), "name": "Shop"})

    response = client.get("/project/readiness")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["stack"]["id"] == "next"
    assert data["stack"]["label"] == "Next.js"
    assert data["stack"]["engine"] == "web"
    assert data["dependencies"]["installed"] is False
    assert data["status"] in {"setup", "blocked"}
    assert data["kova_ready"] is True
    assert any(item["command"] == "npm install" for item in data["commands"])
    assert any(item["command"] == "npm run dev" for item in data["commands"])


def test_readiness_for_empty_folder(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    empty = tmp_path / "empty"
    empty.mkdir()
    client.post("/project/open", json={"path": str(empty)})

    data = client.get("/project/readiness").json()
    assert data["stack"]["id"] == "generic"
    assert data["status"] == "ready"
    assert data["dependencies"]["installed"] is None
    assert any("нет файлов проекта" in item for item in data["warnings"])


def test_readiness_requires_project(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    assert client.get("/project/readiness").status_code == 404


def test_readiness_english_header(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    empty = tmp_path / "empty-en"
    empty.mkdir()
    client.post("/project/open", json={"path": str(empty)})
    data = client.get("/project/readiness", headers={"X-Kova-Language": "en"}).json()
    assert data["summary"] == "Empty folder — start from scratch."
    assert data["kova_note"].startswith("Kova works right after installation")
    assert any("no project files" in item for item in data["warnings"])
