import json
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core import project_health
from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_health_aggregates_existing_signals(tmp_path: Path) -> None:
    root = tmp_path / "store"
    (root / "src" / "components").mkdir(parents=True)
    (root / "tests").mkdir()
    (root / "docs").mkdir()
    (root / "README.md").write_text("# Store\n", encoding="utf-8")
    (root / "package.json").write_text(
        json.dumps({"dependencies": {"next": "15.0.0", "react": "19.0.0"}}),
        encoding="utf-8",
    )
    (root / "src" / "components" / "Button.tsx").write_text(
        "export default function Button() { return <button />; }\n",
        encoding="utf-8",
    )
    (root / "src" / "components" / "ButtonCopy.tsx").write_text(
        "export default function ButtonCopy() { return <button />; }\n",
        encoding="utf-8",
    )
    (root / "src" / "a.ts").write_text(
        "// TODO: replace this module\nimport './b';\nexport const a = 1;\n",
        encoding="utf-8",
    )
    (root / "src" / "b.ts").write_text("import './a';\nexport const b = 2;\n", encoding="utf-8")
    (root / "src" / "debug.log").write_text("log\n", encoding="utf-8")
    (root / "tests" / "app.test.ts").write_text("test('x', () => {});\n", encoding="utf-8")
    (root / "docs" / "guide.md").write_text("# Guide\n", encoding="utf-8")
    hub = root / ".hub"
    hub.mkdir()

    health = project_health.build_health(hub)
    assert health["status"] in {"attention", "blocked"}
    assert health["categories"]["structure"]["junk"] >= 1
    assert health["categories"]["dependencies"]["missing_lockfile"] is True
    assert health["categories"]["tests"]["test_files"] >= 1
    assert health["categories"]["docs"]["status"] == "ok"
    assert health["categories"]["code"]["cycles"] >= 1
    assert health["categories"]["todos"]["total"] >= 1
    assert "performance" in health["categories"]
    codes = {action["code"] for action in health["next_actions"]}
    assert "lockfile" in codes
    assert "cycles" in codes
    assert "junk" in codes
    assert "todos" in codes
    assert 0 <= health["score"] <= 100


def test_health_detects_stale_docs(tmp_path: Path) -> None:
    import os
    import time

    root = tmp_path / "stale"
    (root / "src").mkdir(parents=True)
    (root / "README.md").write_text("# Old\n", encoding="utf-8")
    (root / "src" / "app.py").write_text("print('new')\n", encoding="utf-8")
    old = time.time() - 60 * 86400
    os.utime(root / "README.md", (old, old))
    hub = root / ".hub"
    hub.mkdir()
    health = project_health.build_health(hub)
    assert health["categories"]["docs"]["stale"] is True
    assert health["categories"]["docs"]["stale_days"] >= 30
    assert any(action["code"] == "stale_docs" for action in health["next_actions"])


def test_health_api(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    (game / "README.md").write_text("# Game\n", encoding="utf-8")
    client.post("/project/open", json={"path": str(game)})
    response = client.get("/project-health")
    assert response.status_code == 200, response.text
    body = response.json()
    assert "categories" in body
    assert body["project"]["name"]
    assert "next_actions" in body
