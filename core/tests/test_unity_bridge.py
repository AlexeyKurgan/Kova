import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app
from kova_core.domain.enums import Engine
from kova_core.integrations.engines import EngineInfo
from kova_core.integrations.engines import unity_bridge


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_bridge_install_and_status(tmp_path: Path) -> None:
    root = tmp_path / "unity"
    root.mkdir()
    installed = unity_bridge.ensure_bridge(root)
    assert installed["ok"] is True
    assert installed["version"] == unity_bridge.BRIDGE_VERSION
    path = root / unity_bridge.BRIDGE_RELATIVE
    assert path.is_file()
    text = path.read_text(encoding="utf-8")
    assert "Kova.Editor" in text
    assert "scene_tree" in text
    assert "prefab_tree" in text
    status = unity_bridge.status(root)
    assert status["installed"] is True
    assert status["beta"] is True


def test_bridge_refuses_foreign_file(tmp_path: Path) -> None:
    root = tmp_path / "unity"
    path = root / unity_bridge.BRIDGE_RELATIVE
    path.parent.mkdir(parents=True)
    path.write_text("// user file", encoding="utf-8")
    result = unity_bridge.ensure_bridge(root)
    assert result["ok"] is False
    assert "refusing" in result["message"]
    assert path.read_text(encoding="utf-8") == "// user file"


def test_build_args_and_run_bridge(tmp_path: Path, monkeypatch) -> None:
    root = tmp_path / "unity"
    root.mkdir()
    request = tmp_path / "request.json"
    args = unity_bridge.build_args("unity.exe", root, request)
    assert args[0] == "unity.exe"
    assert "-executeMethod" in args
    assert "Kova.Editor.KovaBridge.Run" in args
    assert "-kovaCommand" in args

    monkeypatch.setattr(
        unity_bridge,
        "detect_engine",
        lambda engine, path: EngineInfo(
            engine=Engine.unity,
            name="Unity",
            installed=True,
            executable="unity.exe",
            project_detected=True,
        ),
    )

    def fake_run(command, **kwargs):
        request_index = command.index("-kovaCommand") + 1
        payload = json.loads(Path(command[request_index]).read_text(encoding="utf-8"))
        Path(payload["output"]).write_text(
            json.dumps(
                {
                    "ok": True,
                    "error": "",
                    "data": json.dumps(
                        {"unity_version": "6000.0.0f1", "nodes": 3}
                    ),
                }
            ),
            encoding="utf-8",
        )
        return subprocess.CompletedProcess(command, 0, "Unity log", "")

    monkeypatch.setattr(unity_bridge.subprocess, "run", fake_run)
    result = unity_bridge.run_bridge(root, "project_info", timeout=30)
    assert result["ok"] is True
    assert result["beta"] is True
    assert result["data"]["unity_version"] == "6000.0.0f1"


def test_bridge_api_status_and_install(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "unity"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    status = client.get("/engines/unity/bridge").json()
    assert status["installed"] is False
    installed = client.post("/engines/unity/bridge/install")
    assert installed.status_code == 200, installed.text
    assert installed.json()["ok"] is True
    status = client.get("/engines/unity/bridge").json()
    assert status["installed"] is True
