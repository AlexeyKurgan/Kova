from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app
from kova_core.engines import godot_scene


SCENE = """[gd_scene load_steps=4 format=3 uid="uid://abc"]

[ext_resource type="Script" path="res://scripts/player.gd" id="1_abc"]
[ext_resource type="PackedScene" path="res://scenes/weapon.tscn" id="2_def"]

[sub_resource type="CircleShape2D" id="CircleShape2D_1"]

[node name="Player" type="CharacterBody2D"]
script = ExtResource("1_abc")
speed = 120.0

[node name="Sprite" type="Sprite2D" parent="."]
position = Vector2(0, -16)

[node name="Weapon" parent="." instance=ExtResource("2_def")]

[node name="Hitbox" type="Area2D" parent="."]

[connection signal="body_entered" from="Hitbox" to="." method="_on_body_entered"]
"""


def test_parse_godot_scene_tree(tmp_path: Path) -> None:
    root = tmp_path / "game"
    (root / "scenes").mkdir(parents=True)
    (root / "scripts").mkdir()
    scene_path = root / "scenes" / "player.tscn"
    scene_path.write_text(SCENE, encoding="utf-8")
    scene = godot_scene.parse_scene(scene_path, root)
    assert scene["path"] == "scenes/player.tscn"
    assert scene["format"] == 3
    assert scene["scripts"] == ["res://scripts/player.gd"]
    assert scene["instanced_scenes"] == ["res://scenes/weapon.tscn"]
    nodes = {node["name"]: node for node in scene["nodes"]}
    assert nodes["Player"]["type"] == "CharacterBody2D"
    assert nodes["Player"]["script"]["kind"] == "ext_resource"
    assert nodes["Player"]["properties"]["speed"] == "120.0"
    assert nodes["Sprite"]["parent"] == "."
    assert nodes["Weapon"]["instance"]["id"] == "2_def"
    assert scene["connections"][0]["method"] == "_on_body_entered"
    index = godot_scene.index_project(root)
    assert index["total"] == 1
    context = godot_scene.context_text(root)
    assert "scenes/player.tscn" in context
    assert "Player:CharacterBody2D" in context


def test_godot_scene_api(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    client = TestClient(create_app())
    game = tmp_path / "game"
    (game / "scenes").mkdir(parents=True)
    (game / "scenes" / "main.tscn").write_text(
        '[gd_scene format=3]\n\n[node name="Main" type="Node2D"]\n',
        encoding="utf-8",
    )
    client.post("/project/open", json={"path": str(game)})
    rows = client.get("/engines/godot/scenes").json()
    assert rows["total"] == 1
    assert rows["scenes"][0]["path"] == "scenes/main.tscn"
    detail = client.get(
        "/engines/godot/scenes/detail",
        params={"path": "scenes/main.tscn"},
    )
    assert detail.status_code == 200
    assert detail.json()["nodes"][0]["type"] == "Node2D"
    missing = client.get(
        "/engines/godot/scenes/detail",
        params={"path": "scenes/missing.tscn"},
    )
    assert missing.status_code == 404
