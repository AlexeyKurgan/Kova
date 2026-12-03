import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app
from kova_core.domain.enums import Engine
from kova_core.engines import godot_bridge
from kova_core.integrations.engines import EngineInfo


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def info() -> EngineInfo:
    return EngineInfo(
        engine=Engine.godot,
        name="Godot",
        installed=True,
        executable="godot.exe",
        project_detected=True,
    )


def test_godot_bridge_install_and_args(tmp_path: Path) -> None:
    root = tmp_path / "game"
    root.mkdir()
    installed = godot_bridge.ensure_bridge(root)
    assert installed["ok"] is True
    path = root / godot_bridge.BRIDGE_RELATIVE
    assert path.is_file()
    text = path.read_text(encoding="utf-8")
    assert "SceneState" in text
    assert "get_state" in text
    assert "get_node_groups" in text
    assert "get_node_group_count" not in text
    assert "var state: SceneState" in text
    args = godot_bridge.build_scene_args(
        "godot.exe", root, path, "res://scenes/main.tscn", tmp_path / "out.json"
    )
    assert args[0] == "godot.exe"
    assert "--headless" in args
    assert "res://addons/kova_bridge/kova_bridge.gd" in args
    assert "res://scenes/main.tscn" in args


def test_godot_bridge_reads_scene(tmp_path: Path, monkeypatch) -> None:
    root = tmp_path / "game"
    root.mkdir()
    monkeypatch.setattr(godot_bridge, "detect_engine", lambda engine, path: info())

    def fake_run(command, **kwargs):
        output = Path(command[-1])
        output.write_text(
            json.dumps(
                {
                    "ok": True,
                    "scene": "res://scenes/main.tscn",
                    "nodes": [{"name": "Main", "type": "Node2D", "path": "."}],
                    "connections": [],
                    "node_count": 1,
                }
            ),
            encoding="utf-8",
        )
        return subprocess.CompletedProcess(command, 0, "Godot log", "")

    monkeypatch.setattr(godot_bridge.subprocess, "run", fake_run)
    result = godot_bridge.read_scene(root, "res://scenes/main.tscn")
    assert result["ok"] is True
    assert result["data"]["node_count"] == 1
    assert result["beta"] is False


def test_godot_export(tmp_path: Path, monkeypatch) -> None:
    root = tmp_path / "game"
    root.mkdir()
    (root / "export_presets.cfg").write_text("[preset.0]\nname=\"Windows\"\n", encoding="utf-8")
    monkeypatch.setattr(godot_bridge, "detect_engine", lambda engine, path: info())

    def fake_run(command, **kwargs):
        target = Path(command[-1])
        target.write_bytes(b"build")
        return subprocess.CompletedProcess(command, 0, "export ok", "")

    monkeypatch.setattr(godot_bridge.subprocess, "run", fake_run)
    result = godot_bridge.export_project(root, "Windows", "build/game.exe")
    assert result["ok"] is True
    assert result["exists"] is True
    assert result["size"] == 5
    assert (root / "build" / "game.exe").is_file()


def test_godot_bridge_api(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "engine": "godot"})
    status = client.get("/engines/godot/bridge").json()
    assert status["installed"] is False
    installed = client.post("/engines/godot/bridge/install")
    assert installed.status_code == 200
    assert installed.json()["ok"] is True
    assert client.get("/engines/godot/bridge").json()["installed"] is True
