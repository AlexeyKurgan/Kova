from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_handoff_answers_where_we_stopped(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    first = client.post(
        "/tasks",
        json={
            "title": "Auth module",
            "goal": "Register and login",
            "criteria": ["Register works", "Login works"],
            "allowed_paths": ["src/auth/"],
        },
    ).json()
    client.patch(
        f"/tasks/{first['id']}",
        json={"next_step": "Which email provider?", "status": "working"},
    )
    second = client.post(
        "/tasks",
        json={"title": "Catalog module", "goal": "Show products"},
    ).json()
    client.patch(f"/tasks/{second['id']}", json={"status": "done"})
    client.post(
        "/decisions",
        json={
            "title": "Use Postgres",
            "decision": "Postgres for commerce data.",
            "consequences": "Migrations are required.",
        },
    )
    client.put(
        "/project-profile",
        json={
            "kind": "ecommerce",
            "summary": "Small storefront",
            "stack": {"framework": "Next.js"},
            "packs": ["storefront", "security"],
        },
    )

    result = client.get("/handoff")
    assert result.status_code == 200, result.text
    body = result.json()
    assert body["counts"]["open_tasks"] == 1
    assert body["counts"]["done_tasks"] >= 1
    assert body["open_tasks"][0]["title"] == "Auth module"
    assert body["next_steps"][0] == "Which email provider?"
    assert body["open_questions"][0] == "Which email provider?"
    assert body["project"]["kind"] == "ecommerce"
    assert "storefront" in body["project"]["packs"]
    assert "Auth module" in body["text"]
    assert "Recent decisions" in body["text"]
    assert "Use Postgres" in body["text"]
    assert "Next three steps" in body["text"]
    seen = client.post("/handoff/seen")
    assert seen.status_code == 200
    assert seen.json()["last_seen_at"]
    after = client.get("/handoff").json()
    assert after["since_last_visit"]["last_seen_at"]
    assert after["since_last_visit"]["tasks_changed"] == 0
    assert "Since last visit" in after["text"]
