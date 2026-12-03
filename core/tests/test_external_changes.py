from pathlib import Path

from fastapi.testclient import TestClient

from kova_core import external_changes, project_index
from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_external_changes_add_modify_delete_and_ack(tmp_path: Path) -> None:
    root = tmp_path / "project"
    (root / "src").mkdir(parents=True)
    (root / "src" / "app.ts").write_text("export const app = 1;\n", encoding="utf-8")
    (root / "src" / "deleted.ts").write_text("export const gone = 1;\n", encoding="utf-8")
    hub = root / ".hub"
    hub.mkdir()
    project_index.scan(hub)

    (root / "src" / "app.ts").write_text("export const app = 2;\n", encoding="utf-8")
    (root / "src" / "new.ts").write_text("export const newFile = 1;\n", encoding="utf-8")
    (root / "src" / "deleted.ts").unlink()

    report = external_changes.detect(hub)
    assert report["counts"]["modified"] >= 1
    assert report["counts"]["added"] >= 1
    assert report["counts"]["deleted"] >= 1
    assert report["total"] >= 3
    paths = {row["path"] for row in report["modified"]}
    assert "src/app.ts" in paths

    ack = external_changes.acknowledge(hub)
    assert ack["files"] >= 1
    empty = external_changes.detect(hub)
    assert empty["total"] == 0
    assert empty["counts"] == {"added": 0, "modified": 0, "deleted": 0}


def test_external_changes_api(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    (game / "readme.md").write_text("base", encoding="utf-8")
    client.post("/project/open", json={"path": str(game)})
    first = client.get("/changes").json()
    assert first["initialized"] is True
    ack = client.post("/changes/ack")
    assert ack.status_code == 200
    (game / "readme.md").write_text("changed", encoding="utf-8")
    report = client.get("/changes").json()
    assert report["counts"]["modified"] >= 1
    client.post("/changes/ack")
    assert client.get("/changes").json()["total"] == 0
