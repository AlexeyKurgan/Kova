import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def grant_consent(client: TestClient, provider_id: str) -> None:
    response = client.patch("/project", json={"remote_consents": [provider_id]})
    assert response.status_code == 200, response.text


def test_project_chat_with_context(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Chat Game"})
    task = client.post("/tasks", json={"title": "Сделать меч", "goal": "Меч для игрока"}).json()
    provider = client.post(
        "/providers",
        json={
            "name": "Chat CLI",
            "command": sys.executable,
            "args": [
                "-c",
                "import sys, pathlib; pathlib.Path('chat_prompt.txt').write_text(sys.argv[1], encoding='utf-8'); print('Ответ ассистента')",
            ],
            "read_only_args": [
                "-c",
                "import sys, pathlib; pathlib.Path('chat_prompt.txt').write_text(sys.argv[1], encoding='utf-8'); print('Ответ ассистента')",
            ],
        },
    ).json()

    grant_consent(client, provider["id"])
    created = client.post(
        "/chats",
        json={"provider_id": provider["id"], "scope": "task", "task_id": task["id"]},
    )
    assert created.status_code == 201
    chat = created.json()
    long_text = "Что делаем дальше? " + ("x" * 3000) + " MARKER_AT_END"
    sent = client.post(
        f"/chats/{chat['id']}/messages",
        json={"text": long_text},
    )
    assert sent.status_code == 200, sent.text

    final = None
    for _ in range(300):
        time.sleep(0.2)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    assert final is not None
    assert final["status"] == "idle", final
    assert [message["role"] for message in final["messages"]] == ["user", "assistant"]
    assert "Ответ ассистента" in final["messages"][1]["content"]
    prompt = (game / "chat_prompt.txt").read_text(encoding="utf-8")
    assert "Сделать меч" in prompt
    assert "Chat Game" in prompt
    assert "Что делаем дальше?" in prompt
    assert "MARKER_AT_END" in prompt

    listed = client.get("/chats").json()
    assert listed[0]["message_count"] == 2
    assert client.delete(f"/chats/{chat['id']}").status_code == 204
    assert client.get("/chats").json() == []


def test_chat_action_create_task(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Action Game"})
    script = tmp_path / "emit_action.py"
    script.write_text(
        "print('Предлагаю создать задачу.')\n"
        "print('```kova-action')\n"
        "print('{\"action\":\"create_task\",\"title\":\"Квест\",\"goal\":\"Сделать квест\",\"criteria\":[\"Квест играется\"]}')\n"
        "print('```')\n",
        encoding="utf-8",
    )
    provider = client.post(
        "/providers",
        json={
            "name": "Action CLI",
            "command": sys.executable,
            "args": [str(script)],
            "read_only_args": [str(script)],
        },
    ).json()
    grant_consent(client, provider["id"])
    chat = client.post(
        "/chats",
        json={"title": "Action", "provider_id": provider["id"]},
    ).json()
    client.post(f"/chats/{chat['id']}/messages", json={"text": "создай задачу"})
    final = None
    for _ in range(300):
        time.sleep(0.2)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    assert final is not None
    message = final["messages"][-1]
    assert "```kova-action" not in message["content"]
    assert len(message["actions"]) == 1
    action = message["actions"][0]
    assert action["status"] == "pending"
    assert action["type"] == "create_task"

    approved = client.post(
        f"/chats/{chat['id']}/actions/{action['id']}",
        json={"decision": "approve"},
    )
    assert approved.status_code == 200, approved.text
    updated = approved.json()["messages"][-1]["actions"][0]
    assert updated["status"] == "approved", updated
    assert updated["result"]["task_id"].startswith("task_")
    tasks = client.get("/tasks").json()
    assert [task["title"] for task in tasks] == ["Квест"]

    second = client.post(
        f"/chats/{chat['id']}/actions/{action['id']}",
        json={"decision": "approve"},
    )
    assert second.status_code == 409


def test_chat_action_update_task(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Update Game"})
    task = client.post("/tasks", json={"title": "Старая", "goal": "Цель"}).json()
    script = tmp_path / "emit_update.py"
    script.write_text(
        "print('Обновляю.')\n"
        "print('```kova-action')\n"
        "print('{\"action\":\"update_task\",\"task_id\":\"%s\",\"status\":\"ready\",\"next_step\":\"Проверить\"}')\n"
        "print('```')\n" % task["id"],
        encoding="utf-8",
    )
    provider = client.post(
        "/providers",
        json={
            "name": "Update CLI",
            "command": sys.executable,
            "args": [str(script)],
            "read_only_args": [str(script)],
        },
    ).json()
    grant_consent(client, provider["id"])
    chat = client.post("/chats", json={"title": "Update", "provider_id": provider["id"]}).json()
    client.post(f"/chats/{chat['id']}/messages", json={"text": "обнови"})
    final = None
    for _ in range(300):
        time.sleep(0.2)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    action = final["messages"][-1]["actions"][0]
    approved = client.post(
        f"/chats/{chat['id']}/actions/{action['id']}",
        json={"decision": "approve"},
    ).json()
    assert approved["messages"][-1]["actions"][0]["status"] == "approved"
    updated = next(item for item in client.get("/tasks").json() if item["id"] == task["id"])
    assert updated["status"] == "ready"
    assert updated["next_step"] == "Проверить"


def test_chat_parses_jsonl_cli_output(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "JSONL Game"})
    script = tmp_path / "emit_jsonl.py"
    script.write_text(
        "import json\n"
        "print(json.dumps({'type':'step_start','part':{'type':'step-start'}}))\n"
        "print(json.dumps({'type':'text','part':{'type':'text','text':'Привет! Я на связи.'}}))\n"
        "print(json.dumps({'type':'step_finish','part':{'type':'step-finish'}}))\n",
        encoding="utf-8",
    )
    provider = client.post(
        "/providers",
        json={
            "name": "JSONL CLI",
            "command": sys.executable,
            "args": [str(script)],
            "read_only_args": [str(script)],
            "output_mode": "jsonl-auto",
        },
    ).json()
    grant_consent(client, provider["id"])
    chat = client.post(
        "/chats",
        json={"title": "JSONL", "provider_id": provider["id"]},
    ).json()
    client.post(f"/chats/{chat['id']}/messages", json={"text": "привет"})
    final = None
    for _ in range(300):
        time.sleep(0.2)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    assert final is not None
    content = final["messages"][-1]["content"]
    assert content == "Привет! Я на связи."
    assert "step_start" not in content
    assert final["messages"][-1].get("activity")
    assert any(item["kind"] == "thought" for item in final["messages"][-1]["activity"])


def test_chat_attachments(tmp_path: Path, monkeypatch) -> None:
    import base64

    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Media Game"})
    provider = client.post(
        "/providers",
        json={
            "name": "Media CLI",
            "command": sys.executable,
            "args": [
                "-c",
                "import sys, pathlib; pathlib.Path('media_prompt.txt').write_text(sys.argv[1], encoding='utf-8'); print('ok')",
            ],
            "read_only_args": [
                "-c",
                "import sys, pathlib; pathlib.Path('media_prompt.txt').write_text(sys.argv[1], encoding='utf-8'); print('ok')",
            ],
        },
    ).json()
    grant_consent(client, provider["id"])
    chat = client.post("/chats", json={"title": "Media", "provider_id": provider["id"]}).json()
    text_data = base64.b64encode("важная заметка".encode("utf-8")).decode("ascii")
    image_data = base64.b64encode(
        base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII="
        )
    ).decode("ascii")
    sent = client.post(
        f"/chats/{chat['id']}/messages",
        json={
            "text": "смотри вложения",
            "attachments": [
                {"name": "note.txt", "mime": "text/plain", "data": text_data},
                {"name": "pixel.png", "mime": "image/png", "data": image_data},
            ],
        },
    )
    assert sent.status_code == 200, sent.text
    final = None
    for _ in range(300):
        time.sleep(0.2)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    assert final is not None
    message = final["messages"][0]
    assert len(message["attachments"]) == 2
    assert {item["kind"] for item in message["attachments"]} == {"text", "image"}
    prompt = (game / "media_prompt.txt").read_text(encoding="utf-8")
    assert "note.txt" in prompt
    assert "важная заметка" in prompt
    assert "pixel.png" in prompt
    attachment_id = message["attachments"][0]["id"]
    served = client.get(f"/chats/{chat['id']}/attachments/{attachment_id}")
    assert served.status_code == 200
    assert served.content


def test_chat_external_paths_are_validated(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Shared Game"})
    shared = tmp_path / "shared"
    shared.mkdir()
    chat = client.post("/chats", json={"title": "Access"}).json()
    assert chat["external_paths"] == []

    updated = client.patch(
        f"/chats/{chat['id']}",
        json={
            "external_paths": [
                str(shared),
                "relative/path",
                str(tmp_path / "missing"),
                f'"{shared}"',
            ]
        },
    )
    assert updated.status_code == 200, updated.text
    rows = updated.json()["external_paths"]
    assert rows == [str(shared.resolve())]


def test_local_only_blocks_remote_cli(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Local Game"})
    marker = tmp_path / "should_not_run.txt"
    provider = client.post(
        "/providers",
        json={
            "name": "Remote CLI",
            "command": sys.executable,
            "args": ["-c", f"open(r'{marker}', 'w').write('ran')"],
            "read_only_args": ["-c", f"open(r'{marker}', 'w').write('ran')"],
        },
    ).json()
    chat = client.post("/chats", json={"provider_id": provider["id"]}).json()
    grant_consent(client, provider["id"])
    updated = client.patch("/project", json={"local_only": True})
    assert updated.status_code == 200, updated.text
    assert updated.json()["project"]["local_only"] is True

    sent = client.post(f"/chats/{chat['id']}/messages", json={"text": "привет"})
    assert sent.status_code == 200, sent.text
    final = sent.json()
    assert final["status"] == "idle"
    assert [message["role"] for message in final["messages"]] == ["user", "assistant"]
    assert "только локальные" in final["messages"][-1]["content"].lower()
    assert not marker.exists()


def test_remote_provider_requires_consent(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Consent Game"})
    marker = tmp_path / "ran.txt"
    provider = client.post(
        "/providers",
        json={
            "name": "Consent CLI",
            "command": sys.executable,
            "args": ["-c", f"open(r'{marker}', 'w').write('ran')"],
            "read_only_args": ["-c", f"open(r'{marker}', 'w').write('ran')"],
        },
    ).json()
    chat = client.post("/chats", json={"provider_id": provider["id"]}).json()

    blocked = client.post(f"/chats/{chat['id']}/messages", json={"text": "привет"}).json()
    assert [message["role"] for message in blocked["messages"]] == ["user", "assistant"]
    assert "подтвердить отправку" in blocked["messages"][-1]["content"].lower()
    assert blocked["error"] == "consent-required"
    assert not marker.exists()

    grant_consent(client, provider["id"])
    sent = client.post(f"/chats/{chat['id']}/messages", json={"text": "теперь можно"}).json()
    for _ in range(100):
        if sent["status"] != "running":
            break
        time.sleep(0.1)
        sent = client.get(f"/chats/{chat['id']}").json()
    assert sent["status"] == "idle"
    assert marker.exists()
    project = client.get("/project").json()
    assert provider["id"] in project["project"]["remote_consents"]


def test_chat_can_propose_project_settings(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Settings Game"})
    script = tmp_path / "emit_settings.py"
    script.write_text(
        "print('Предлагаю безопасные настройки.')\n"
        "print('```kova-action')\n"
        "print('{\"action\":\"update_project_settings\",\"isolation\":\"sandbox\",\"max_parallel_runs\":2,\"local_only\":true,\"egress_guard\":true}')\n"
        "print('```')\n",
        encoding="utf-8",
    )
    provider = client.post(
        "/providers",
        json={
            "name": "Settings CLI",
            "command": sys.executable,
            "args": [str(script)],
            "read_only_args": [str(script)],
        },
    ).json()
    grant_consent(client, provider["id"])
    chat = client.post("/chats", json={"provider_id": provider["id"]}).json()
    client.post(f"/chats/{chat['id']}/messages", json={"text": "настрой проект"})
    final = None
    for _ in range(100):
        time.sleep(0.1)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    action = final["messages"][-1]["actions"][0]
    assert action["type"] == "update_project_settings"
    approved = client.post(
        f"/chats/{chat['id']}/actions/{action['id']}",
        json={"decision": "approve"},
    )
    assert approved.status_code == 200, approved.text
    project = client.get("/project").json()["project"]
    assert project["isolation"] == "sandbox"
    assert project["max_parallel_runs"] == 2
    assert project["local_only"] is True
    assert project["egress_guard"] is True


def test_empty_cli_output_still_adds_assistant_message(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Silent Game"})
    script = tmp_path / "silent.py"
    script.write_text("from pathlib import Path; Path('silent.txt').write_text('x')", encoding="utf-8")
    provider = client.post(
        "/providers",
        json={
            "name": "Silent CLI",
            "command": sys.executable,
            "args": [str(script)],
            "read_only_args": [str(script)],
        },
    ).json()
    grant_consent(client, provider["id"])
    chat = client.post("/chats", json={"provider_id": provider["id"]}).json()
    client.post(f"/chats/{chat['id']}/messages", json={"text": "молчи"})
    final = None
    for _ in range(100):
        time.sleep(0.1)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    assert final is not None
    assert [message["role"] for message in final["messages"]] == ["user", "assistant"]
    assert "без текстового ответа" in final["messages"][-1]["content"]


def test_api_chat_uses_selected_chat_model(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Model Game"})
    provider = client.post(
        "/providers",
        json={
            "name": "Local API",
            "kind": "api",
            "api_url": "http://127.0.0.1:9/v1/chat/completions",
            "api_model": "old-model",
            "api_style": "openai",
        },
    ).json()
    assert provider["installed"] is True
    chat = client.post(
        "/chats",
        json={"provider_id": provider["id"], "model": "new-model"},
    ).json()
    captured: dict[str, str] = {}

    def fake_run(provider, prompt, api_key, **kwargs):
        captured["model"] = str(provider.get("api_model") or "")
        return "ok", {"total_tokens": 42}

    monkeypatch.setattr("kova_core.chats.run_api_chat", fake_run)
    client.post(f"/chats/{chat['id']}/messages", json={"text": "привет"})
    final = None
    for _ in range(100):
        time.sleep(0.1)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    assert final is not None
    assert captured["model"] == "new-model"
    assert final["used_tokens"] == 42


def test_chat_prompt_avoids_repeating_project_read(tmp_path: Path, monkeypatch) -> None:
    from kova_core.chats import _prompt, get_chat

    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Prompt Game"})
    chat = client.post("/chats", json={"title": "Prompt"}).json()
    hub = Path(client.get("/project").json()["path"]) / ".hub"
    stored = get_chat(hub, chat["id"])
    assert stored is not None
    system, _prompt_text = _prompt(hub, stored)
    assert "не начинай с отчёта" in system.lower()
    assert "проверил папку" in system.lower()


def test_chat_prompt_includes_project_materials_and_links(tmp_path: Path, monkeypatch) -> None:
    from kova_core.chats import _prompt, get_chat

    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    (game / "README.md").write_text(
        "# Game\n\nЗапуск: npm install, затем npm run dev.\n", encoding="utf-8"
    )
    client.post("/project/open", json={"path": str(game), "name": "Prompt Game"})
    chat = client.post("/chats", json={"title": "Prompt"}).json()
    hub = Path(client.get("/project").json()["path"]) / ".hub"
    stored = get_chat(hub, chat["id"])
    assert stored is not None
    stored["messages"] = [
        {"role": "user", "content": "Как запустить проект?", "attachments": []}
    ]
    _system, prompt_text = _prompt(hub, stored)
    assert "Карта проекта" in prompt_text
    assert "README.md" in prompt_text
    assert "npm install" in prompt_text
    assert "kova://docs/readiness" in _system


def test_chat_action_payload_can_be_edited(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Edit Game"})
    script = tmp_path / "emit_edit.py"
    script.write_text(
        "print('Предлагаю задачу.')\n"
        "print('```kova-action')\n"
        "print('{\"action\":\"create_task\",\"title\":\"Черновик\",\"goal\":\"Старая цель\",\"criteria\":[\"Старый критерий\"]}')\n"
        "print('```')\n",
        encoding="utf-8",
    )
    provider = client.post(
        "/providers",
        json={
            "name": "Edit CLI",
            "command": sys.executable,
            "args": [str(script)],
            "read_only_args": [str(script)],
        },
    ).json()
    grant_consent(client, provider["id"])
    chat = client.post("/chats", json={"title": "Edit", "provider_id": provider["id"]}).json()
    client.post(f"/chats/{chat['id']}/messages", json={"text": "создай задачу"})
    final = None
    for _ in range(300):
        time.sleep(0.2)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    action = final["messages"][-1]["actions"][0]
    approved = client.post(
        f"/chats/{chat['id']}/actions/{action['id']}",
        json={
            "decision": "approve",
            "payload": {
                "title": "Новая задача",
                "goal": "Новая цель",
                "criteria": ["Первый критерий", "Второй критерий"],
                "module": "QA",
            },
        },
    )
    assert approved.status_code == 200, approved.text
    tasks = client.get("/tasks").json()
    assert tasks[0]["title"] == "Новая задача"
    assert tasks[0]["goal"] == "Новая цель"
    assert [item["text"] for item in tasks[0]["criteria"]] == [
        "Первый критерий",
        "Второй критерий",
    ]
    assert tasks[0]["module"] == "QA"


def test_chat_skill_and_context_refs_reach_prompt(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game), "name": "Prompt Game"})
    task = client.post(
        "/tasks",
        json={"title": "Контекстная задача", "goal": "Уникальная цель контекста"},
    ).json()
    skills = client.get("/skills").json()
    skill_name = skills[0]["name"]
    prompt_file = tmp_path / "chat_prompt.txt"
    code = (
        "import sys, pathlib; "
        f"pathlib.Path({str(prompt_file)!r}).write_text(sys.argv[1], encoding='utf-8'); "
        "print('Ответ')"
    )
    provider = client.post(
        "/providers",
        json={
            "name": "Prompt CLI",
            "command": sys.executable,
            "args": ["-c", code],
            "read_only_args": ["-c", code],
        },
    ).json()
    grant_consent(client, provider["id"])
    chat = client.post("/chats", json={"title": "Prompt", "provider_id": provider["id"]}).json()
    client.post(
        f"/chats/{chat['id']}/messages",
        json={
            "text": "проверь контекст",
            "skills": [skill_name],
            "context_refs": [{"kind": "task", "id": task["id"]}],
        },
    )
    for _ in range(300):
        time.sleep(0.2)
        if client.get(f"/chats/{chat['id']}").json()["status"] != "running":
            break
    prompt = prompt_file.read_text(encoding="utf-8")
    assert "## Скиллы задачи" in prompt
    assert "## Явно добавленный контекст" in prompt
    assert "Контекстная задача" in prompt
    assert "Уникальная цель контекста" in prompt
