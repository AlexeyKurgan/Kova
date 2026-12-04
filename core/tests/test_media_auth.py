from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app


def test_media_accepts_query_token(tmp_path: Path, monkeypatch) -> None:
    token = "test-owner-token"
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("KOVA_CORE_TOKEN", token)
    client = TestClient(create_app())
    auth = {"X-Kova-Token": token}

    game = tmp_path / "game"
    game.mkdir()
    assert client.post("/project/open", json={"path": str(game)}, headers=auth).status_code == 200
    source = tmp_path / "icon.png"
    source.write_bytes(b"png-bytes")
    asset = client.post(
        "/assets/import",
        json={"path": str(source)},
        headers=auth,
    ).json()

    hub = game / ".hub"
    preview = hub / "artifacts" / "previews" / f"{asset['id']}.png"
    preview.parent.mkdir(parents=True, exist_ok=True)
    preview.write_bytes(b"preview-bytes")
    stored = client.get(f"/assets/{asset['id']}", headers=auth).json()
    stored["preview"] = f"artifacts/previews/{asset['id']}.png"
    asset_file = hub / "assets" / f"{asset['id']}.json"
    asset_file.write_text(
        __import__("json").dumps(stored),
        encoding="utf-8",
    )

    assert client.get(f"/assets/{asset['id']}/preview").status_code == 401
    assert (
        client.get(f"/assets/{asset['id']}/preview?token={token}").content
        == b"preview-bytes"
    )
    assert (
        client.get(
            f"/assets/{asset['id']}/preview",
            headers=auth,
        ).content
        == b"preview-bytes"
    )
    # Query token is not accepted for non-media endpoints.
    assert client.get(f"/assets?token={token}").status_code == 401


def test_run_diff_file_accepts_query_token(tmp_path: Path, monkeypatch) -> None:
    token = "test-owner-token"
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("KOVA_CORE_TOKEN", token)
    client = TestClient(create_app())
    auth = {"X-Kova-Token": token}

    game = tmp_path / "game"
    game.mkdir()
    assert client.post("/project/open", json={"path": str(game)}, headers=auth).status_code == 200
    (game / "note.txt").write_text("after\n", encoding="utf-8")
    run_dir = game / ".hub" / "agents" / "runs"
    run_dir.mkdir(parents=True)
    (run_dir / "run_file.json").write_text(
        __import__("json").dumps(
            {
                "id": "run_file",
                "task_id": "task_file",
                "status": "succeeded",
                "snapshot_id": "",
                "worktree_path": "",
                "changes": [{"path": "note.txt", "status": "modified"}],
            }
        ),
        encoding="utf-8",
    )

    assert (
        client.get("/ai/runs/run_file/changes/0/file?side=after").status_code == 401
    )
    media = client.get(
        f"/ai/runs/run_file/changes/0/file?side=after&token={token}"
    )
    assert media.status_code == 200
    assert media.text.replace("\r\n", "\n") == "after\n"
    assert media.headers["content-type"].startswith("text/plain")


def test_project_raw_file_accepts_query_token(tmp_path: Path, monkeypatch) -> None:
    token = "test-owner-token"
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("KOVA_CORE_TOKEN", token)
    client = TestClient(create_app())
    auth = {"X-Kova-Token": token}

    game = tmp_path / "game"
    game.mkdir()
    assert client.post("/project/open", json={"path": str(game)}, headers=auth).status_code == 200
    (game / "logo.svg").write_text("<svg></svg>\n", encoding="utf-8")

    assert client.get("/files/raw?path=logo.svg").status_code == 401
    raw = client.get(f"/files/raw?path=logo.svg&token={token}")
    assert raw.status_code == 200
    assert raw.text.replace("\r\n", "\n") == "<svg></svg>\n"
    # Query token stays limited to media endpoints.
    assert client.get(f"/files/content?path=logo.svg&token={token}").status_code == 401
