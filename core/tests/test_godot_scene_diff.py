import json
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app
from kova_core.engines import godot_scene_diff

BEFORE = """[gd_scene format=3]

[ext_resource type="Script" path="res://scripts/player.gd" id="1"]
[ext_resource type="PackedScene" path="res://scenes/weapon.tscn" id="2"]

[node name="Player" type="CharacterBody2D"]
position = Vector2(0, 0)
script = ExtResource("1")

[node name="Sprite" type="Sprite2D" parent="."]

[connection signal="body_entered" from="Hitbox" to="." method="_on_hit"]
"""

AFTER = """[gd_scene format=3]

[ext_resource type="Script" path="res://scripts/player.gd" id="1"]
[ext_resource type="PackedScene" path="res://scenes/weapon.tscn" id="2"]

[node name="Player" type="CharacterBody2D"]
position = Vector2(10, 0)
script = ExtResource("1")

[node name="Weapon" parent="." instance=ExtResource("2")]

[connection signal="body_entered" from="Hitbox" to="." method="_on_hit"]
[connection signal="area_entered" from="Pickup" to="." method="_on_pickup"]
"""


def test_scene_diff_nodes_connections_and_properties() -> None:
    diff = godot_scene_diff.diff_texts(BEFORE, AFTER, "scenes/player.tscn")
    assert diff["summary"]["added"] == 1
    assert diff["summary"]["removed"] == 1
    assert diff["summary"]["changed"] == 1
    assert diff["summary"]["connections_added"] == 1
    added = diff["nodes"]["added"][0]
    assert added["name"] == "Weapon"
    removed = diff["nodes"]["removed"][0]
    assert removed["name"] == "Sprite"
    changed = diff["nodes"]["changed"][0]
    assert changed["path"] == "Player"
    assert changed["properties"][0]["name"] == "position"
    assert diff["connections"]["added"][0]["signal"] == "area_entered"


def test_scene_diff_api(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    client = TestClient(create_app())
    game = tmp_path / "game"
    (game / "scenes").mkdir(parents=True)
    (game / "scenes" / "player.tscn").write_text(AFTER, encoding="utf-8")
    client.post("/project/open", json={"path": str(game)})
    hub = game / ".hub"
    snapshot_id = "snap_test"
    target = hub / "snapshots" / snapshot_id / "tree" / "scenes" / "player.tscn"
    target.parent.mkdir(parents=True)
    target.write_text(BEFORE, encoding="utf-8")
    run_dir = hub / "agents" / "runs"
    run_dir.mkdir(parents=True)
    (run_dir / "run_test.json").write_text(
        json.dumps(
            {
                "id": "run_test",
                "task_id": "task_test",
                "status": "succeeded",
                "snapshot_id": snapshot_id,
                "worktree_path": "",
                "changes": [],
            }
        ),
        encoding="utf-8",
    )
    response = client.get(
        "/engines/godot/scenes/diff",
        params={"run_id": "run_test", "path": "scenes/player.tscn"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["summary"]["added"] == 1
    assert body["nodes"]["added"][0]["name"] == "Weapon"
