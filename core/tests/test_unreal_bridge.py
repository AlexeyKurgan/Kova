import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app
from kova_core.domain.enums import Engine
from kova_core.integrations.engines import EngineInfo
from kova_core.integrations.engines import unreal_bridge


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_unreal_bridge_install_and_status(tmp_path: Path) -> None:
    root = tmp_path / "unreal"
    root.mkdir()
    installed = unreal_bridge.ensure_bridge(root)
    assert installed["ok"] is True
    path = root / unreal_bridge.BRIDGE_RELATIVE
    assert path.is_file()
    text = path.read_text(encoding="utf-8")
    assert "EditorLevelLibrary" in text
    assert "AssetRegistryHelpers" in text
    assert unreal_bridge.status(root)["installed"] is True
    assert unreal_bridge.status(root)["beta"] is True


def test_unreal_bridge_refuses_foreign_file(tmp_path: Path) -> None:
    root = tmp_path / "unreal"
    path = root / unreal_bridge.BRIDGE_RELATIVE
    path.parent.mkdir(parents=True)
    path.write_text("# user script", encoding="utf-8")
    result = unreal_bridge.ensure_bridge(root)
    assert result["ok"] is False
    assert path.read_text(encoding="utf-8") == "# user script"


def test_unreal_bridge_run_and_args(tmp_path: Path, monkeypatch) -> None:
    root = tmp_path / "unreal"
    root.mkdir()
    uproject = root / "Game.uproject"
    uproject.write_text("{}", encoding="utf-8")
    script = root / unreal_bridge.BRIDGE_RELATIVE
    args = unreal_bridge.build_args("UnrealEditor-Cmd.exe", uproject, script)
    assert args[0] == "UnrealEditor-Cmd.exe"
    assert "-run=pythonscript" in args
    assert f"-script={script}" in args

    monkeypatch.setattr(
        unreal_bridge,
        "detect_engine",
        lambda engine, path: EngineInfo(
            engine=Engine.unreal,
            name="Unreal",
            installed=True,
            executable="UnrealEditor-Cmd.exe",
            project_detected=True,
            project_file=str(uproject),
        ),
    )

    def fake_run(command, **kwargs):
        request = json.loads(
            Path(kwargs["env"]["KOVA_BRIDGE_REQUEST"]).read_text(encoding="utf-8")
        )
        Path(request["output"]).write_text(
            json.dumps({"ok": True, "data": [{"name": "PlayerStart"}]}),
            encoding="utf-8",
        )
        return subprocess.CompletedProcess(command, 0, "Unreal log", "")

    monkeypatch.setattr(unreal_bridge.subprocess, "run", fake_run)
    result = unreal_bridge.run_bridge(root, "level_actors", timeout=30)
    assert result["ok"] is True
    assert result["beta"] is True
    assert result["data"][0]["name"] == "PlayerStart"


def test_unreal_bridge_api(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "unreal"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    status = client.get("/engines/unreal/bridge").json()
    assert status["installed"] is False
    installed = client.post("/engines/unreal/bridge/install")
    assert installed.status_code == 200, installed.text
    assert installed.json()["ok"] is True
    assert client.get("/engines/unreal/bridge").json()["installed"] is True
