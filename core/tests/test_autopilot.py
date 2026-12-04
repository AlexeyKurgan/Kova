import subprocess
import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.agents.autopilot import (
    _parse_plan,
    _parse_review,
    reviewer_is_independent,
)
from kova_core.chats import _enrich_actions, _execute_action, _parse_actions
from kova_core.domain.autopilot import AutopilotConfig
from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_autopilot_module_list_and_config(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    assert client.post("/project/open", json={"path": str(game)}).status_code == 200

    first = client.post(
        "/tasks",
        json={
            "title": "Auth schema",
            "type": "document",
            "module": "Auth",
            "goal": "Describe the auth schema.",
            "criteria": ["Schema is documented"],
        },
    ).json()
    second = client.post(
        "/tasks",
        json={
            "title": "Auth flow",
            "type": "code",
            "module": "Auth",
            "depends_on": [first["id"]],
            "goal": "Implement the auth flow.",
            "criteria": ["Flow works"],
        },
    ).json()
    client.post("/tasks", json={"title": "Unscoped", "type": "code"})

    child = client.post(
        "/tasks",
        json={
            "title": "Auth continuation",
            "type": "code",
            "module": "Auth",
            "parent_task_id": second["id"],
        },
    ).json()
    assert second["id"] in child["depends_on"]

    modules = client.get("/autopilot/modules")
    assert modules.status_code == 200
    assert modules.json() == [
        {"module": "Auth", "open": 3, "done": 0, "total": 3}
    ]

    updated = client.patch(
        "/autopilot",
        json={
            "enabled": True,
            "start_at": "10:00",
            "module": "Auth",
            "implementer_provider": "opencode",
            "reviewer_provider": "opencode",
            "max_rounds": 2,
        },
    )
    assert updated.status_code == 200, updated.text
    payload = updated.json()
    assert payload["config"]["start_at"] == "10:00"
    assert payload["config"]["max_rounds"] == 2
    assert client.get("/autopilot").json()["config"]["module"] == "Auth"

    # A missing provider is a user-facing validation error, not a 500.
    started = client.post(
        "/autopilot/start",
        json={"module": "Auth", "implementer_provider": "missing", "reviewer_provider": "missing"},
    )
    assert started.status_code == 404
    same = client.post(
        "/autopilot/start",
        json={
            "module": "Auth",
            "implementer_provider": "opencode",
            "reviewer_provider": "opencode",
        },
    )
    assert same.status_code == 422
    assert second["module"] == "Auth"


def test_autopilot_planner_creates_module_tasks(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    assert client.post("/project/open", json={"path": str(game)}).status_code == 200

    planner = tmp_path / "planner.py"
    planner.write_text(
        'import sys\n'
        'from pathlib import Path\n'
        'Path("planner_model.txt").write_text(sys.argv[1], encoding="utf-8")\n'
        'print(\'{"tasks":['
        '{"title":"Billing schema","type":"document","goal":"Describe billing data.",'
        '"criteria":["Schema documented"],"depends_on":[]},'
        '{"title":"Billing API","type":"code","goal":"Implement billing endpoints.",'
        '"criteria":["Invoice endpoint works"],"depends_on":[0]}'
        ']}\')\n',
        encoding="utf-8",
    )
    provider = client.post(
        "/providers",
        json={
            "name": "Auto Planner",
            "command": sys.executable,
            "args": [str(planner), "{model}"],
        },
    )
    assert provider.status_code == 201, provider.text

    response = client.post(
        "/autopilot/plan",
        json={
            "module": "Billing",
            "goal": "Add subscription billing",
            "planner_provider": provider.json()["id"],
            "planner_model": "planner-model",
            "max_tasks": 4,
        },
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["module"] == "Billing"
    assert (game / "planner_model.txt").read_text(encoding="utf-8") == "planner-model"
    assert [task["title"] for task in payload["tasks"]] == [
        "Billing schema",
        "Billing API",
    ]
    created = [
        task for task in client.get("/tasks").json() if task["module"] == "Billing"
    ]
    assert len(created) == 2
    second = next(task for task in created if task["title"] == "Billing API")
    first = next(task for task in created if task["title"] == "Billing schema")
    assert second["depends_on"] == [first["id"]]

    graph = client.get("/autopilot/modules/Billing")
    assert graph.status_code == 200, graph.text
    levels = {task["title"]: task["level"] for task in graph.json()["tasks"]}
    assert levels == {"Billing schema": 0, "Billing API": 1}

    repeated = client.post(
        "/autopilot/plan",
        json={
            "module": "Billing",
            "goal": "Add subscription billing",
            "planner_provider": provider.json()["id"],
        },
    )
    assert repeated.status_code == 422

    chat_plan = _execute_action(
        game / ".hub",
        {
            "type": "plan_module",
            "payload": {
                "module": "Payments",
                "goal": "Add payments",
                "planner_provider": provider.json()["id"],
            },
        },
    )
    assert chat_plan["status"] == "planned"
    assert chat_plan["tasks"] == 2
    assert chat_plan["task_id"]
    assert len(
        [task for task in client.get("/tasks").json() if task["module"] == "Payments"]
    ) == 2

    chat_schedule = _execute_action(
        game / ".hub",
        {
            "type": "plan_module",
            "payload": {
                "module": "Payments scheduled",
                "goal": "Add scheduled payments",
                "planner_provider": provider.json()["id"],
                "implementer_provider": "impl-x",
                "reviewer_provider": "review-x",
                "max_rounds": 2,
                "start_at": "09:30",
            },
        },
    )
    assert chat_schedule["status"] == "scheduled"
    assert chat_schedule["start_at"] == "09:30"
    config = client.get("/autopilot").json()["config"]
    assert config["enabled"] is True
    assert config["module"] == "Payments scheduled"
    assert config["start_at"] == "09:30"


def test_reviewer_independence_uses_model_when_provider_is_shared() -> None:
    same = AutopilotConfig(
        implementer_provider="opencode",
        reviewer_provider="opencode",
    )
    assert reviewer_is_independent(same) is False

    different_models = AutopilotConfig(
        implementer_provider="opencode",
        implementer_model="opencode/big-pickle",
        reviewer_provider="opencode",
        reviewer_model="opencode-go/kimi-k3",
    )
    assert reviewer_is_independent(different_models) is True

    different_providers = AutopilotConfig(
        implementer_provider="opencode",
        reviewer_provider="codex",
    )
    assert reviewer_is_independent(different_providers) is True


def test_parse_plan_extracts_fenced_json_and_orders_dependencies() -> None:
    rows = _parse_plan(
        """Here is the plan.
```json
{"tasks":[{"title":"One","type":"code","goal":"First","criteria":["ok"],"depends_on":[]},{"title":"Two","type":"code","goal":"Second","criteria":["ok"],"depends_on":[0]}]}
```"""
    )
    assert [row["title"] for row in rows] == ["One", "Two"]
    assert rows[1]["depends_on"] == [0]

    forward = _parse_plan(
        '{"tasks":[{"title":"One","depends_on":[1]},{"title":"Two","depends_on":[]}]}'
    )
    assert forward[0]["depends_on"] == []


def test_parse_review_accepts_json_and_plain_verdicts() -> None:
    parsed = _parse_review(
        '{"verdict":"approved","summary":"looks good","issues":[]}'
    )
    assert parsed["verdict"] == "approved"
    assert parsed["summary"] == "looks good"

    fenced = _parse_review(
        'Some prose\n{"verdict":"rework","summary":"fix it","issues":["missing test"]}\n'
    )
    assert fenced["verdict"] == "rework"
    assert fenced["issues"] == ["missing test"]

    assert _parse_review("APPROVED")["verdict"] == "approved"
    assert _parse_review("nothing useful")["verdict"] == "blocked"


def test_autopilot_runs_a_module_and_auto_accepts(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    (game / "README.md").write_text("# test\n", encoding="utf-8")
    subprocess.run(["git", "init", "-q"], cwd=game, check=False)
    subprocess.run(["git", "add", "."], cwd=game, check=False)
    subprocess.run(
        ["git", "-c", "user.email=a@b.c", "-c", "user.name=a", "commit", "-qm", "init"],
        cwd=game,
        check=False,
    )
    assert client.post("/project/open", json={"path": str(game)}).status_code == 200

    implementer = tmp_path / "implementer.py"
    implementer.write_text(
        'from pathlib import Path\nPath("hello.txt").write_text("hello\\n")\nprint("Implemented hello")\n',
        encoding="utf-8",
    )
    reviewer = tmp_path / "reviewer.py"
    reviewer.write_text(
        'print(\'{"verdict":"approved","summary":"ok","issues":[]}\')\n',
        encoding="utf-8",
    )
    impl = client.post(
        "/providers",
        json={"name": "Auto Impl", "command": sys.executable, "args": [str(implementer)]},
    )
    review = client.post(
        "/providers",
        json={
            "name": "Auto Review",
            "command": sys.executable,
            "args": [str(reviewer)],
            "read_only_args": [str(reviewer), "{prompt}"],
        },
    )
    assert impl.status_code == 201, impl.text
    assert review.status_code == 201, review.text
    task = client.post(
        "/tasks",
        json={
            "title": "Write hello",
            "type": "code",
            "module": "Auto",
            "goal": "Create hello.txt",
            "criteria": ["hello exists"],
            "allowed_paths": ["hello.txt"],
        },
    )
    assert task.status_code == 201, task.text

    started = client.post(
        "/autopilot/start",
        json={
            "module": "Auto",
            "implementer_provider": impl.json()["id"],
            "implementer_model": "impl-model",
            "reviewer_provider": review.json()["id"],
            "reviewer_model": "review-model",
            "max_rounds": 1,
        },
    )
    assert started.status_code == 200, started.text

    final = None
    for _ in range(90):
        time.sleep(1)
        final = client.get("/autopilot").json()
        if final.get("run") and final["run"]["status"] not in {"queued", "running"}:
            break
    assert final is not None
    assert final["run"]["status"] == "done", final
    assert final["run"]["entries"][0]["status"] == "succeeded", final
    assert (game / "hello.txt").read_text(encoding="utf-8") == "hello\n"
    assert next(
        row for row in client.get("/tasks").json() if row["id"] == task.json()["id"]
    )["status"] == "done"

    scheduled = _execute_action(
        game / ".hub",
        {
            "type": "schedule_autopilot",
            "payload": {
                "module": "Auto",
                "implementer_provider": impl.json()["id"],
                "reviewer_provider": review.json()["id"],
                "max_rounds": 2,
                "start_at": "10:30",
            },
        },
    )
    assert scheduled["status"] == "scheduled"
    config = client.get("/autopilot").json()["config"]
    assert config["enabled"] is True
    assert config["start_at"] == "10:30"


def test_chat_update_task_accepts_criteria_module_and_preview(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    assert client.post("/project/open", json={"path": str(game)}).status_code == 200
    task = client.post(
        "/tasks",
        json={
            "title": "Game",
            "type": "code",
            "module": "Old",
            "criteria": ["Old criterion"],
        },
    ).json()

    clean, actions = _parse_actions(
        f"""Обновляю задачу.
```kova-action
{{"action":"update_task","task_id":"{task["id"]}","module":"Игра","criteria":["Поле 3x3","Победа и ничья"],"depends_on":[]}}
```"""
    )
    assert clean == "Обновляю задачу."
    action = actions[0]
    assert action["payload"]["criteria"] == ["Поле 3x3", "Победа и ничья"]
    assert action["payload"]["module"] == "Игра"

    enriched = _enrich_actions(game / ".hub", [action])[0]
    preview = enriched["preview"]
    assert preview["task"]["id"] == task["id"]
    assert preview["criteria"]["added"] == ["Поле 3x3", "Победа и ничья"]
    assert preview["criteria"]["removed"] == ["Old criterion"]

    result = _execute_action(game / ".hub", enriched)
    assert result["undo_available"] is True
    saved = next(
        row for row in client.get("/tasks").json() if row["id"] == task["id"]
    )
    assert saved["module"] == "Игра"
    assert [item["text"] for item in saved["criteria"]] == [
        "Поле 3x3",
        "Победа и ничья",
    ]


def test_chat_autopilot_actions_are_parsed() -> None:
    clean, actions = _parse_actions(
        """Запускаю.
```kova-action
{"action":"start_autopilot","module":"Auth","implementer_provider":"opencode","reviewer_provider":"codex","max_rounds":2}
```"""
    )
    assert clean == "Запускаю."
    assert len(actions) == 1
    assert actions[0]["type"] == "start_autopilot"
    assert actions[0]["payload"]["module"] == "Auth"
    assert actions[0]["payload"]["max_rounds"] == 2

    clean, actions = _parse_actions(
        """Планирую.
```kova-action
{"action":"schedule_autopilot","module":"Auth","implementer_provider":"opencode","reviewer_provider":"codex","max_rounds":1,"start_at":"10:30"}
```"""
    )


    clean, actions = _parse_actions(
        """Готовлю модуль.
```kova-action
{"action":"plan_module","module":"Billing","goal":"Add subscription billing","planner_provider":"gemini","implementer_provider":"opencode","reviewer_provider":"codex","max_rounds":2}
```"""
    )
    assert clean == "Готовлю модуль."
    assert actions[0]["type"] == "plan_module"
    assert actions[0]["payload"]["planner_provider"] == "gemini"
    assert actions[0]["payload"]["module"] == "Billing"

    clean, actions = _parse_actions(
        """Ставлю на утро.
```kova-action
{"action":"plan_module","module":"Billing","goal":"Add subscription billing","planner_provider":"gemini","implementer_provider":"opencode","reviewer_provider":"codex","start_at":"09:30"}
```"""
    )
    assert actions[0]["payload"]["start_at"] == "09:30"


def test_chat_plan_module_action_creates_and_returns_module(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    assert client.post("/project/open", json={"path": str(game)}).status_code == 200

    planner = tmp_path / "plan_chat.py"
    planner.write_text(
        'print(\'{"tasks":['
        '{"title":"Chat schema","type":"document","goal":"Describe the module.",'
        '"criteria":["Schema documented"],"depends_on":[]},'
        '{"title":"Chat code","type":"code","goal":"Implement the module.",'
        '"criteria":["Module works"],"depends_on":[0]}'
        ']}\')\n',
        encoding="utf-8",
    )
    planner_provider = client.post(
        "/providers",
        json={
            "name": "Chat Planner",
            "command": sys.executable,
            "args": [str(planner)],
        },
    )
    assert planner_provider.status_code == 201, planner_provider.text
    planner_id = planner_provider.json()["id"]

    chat_script = tmp_path / "emit_plan_action.py"
    action = (
        '{"action":"plan_module","module":"Chat Billing",'
        '"goal":"Add billing to the project.",'
        f'"planner_provider":"{planner_id}"'
        "}"
    )
    escaped = action.replace("'", "\'")
    chat_script.write_text(
        "print('Предлагаю создать модуль.')\n"
        "print('```kova-action')\n"
        f"print('{escaped}')\n"
        "print('```')\n",
        encoding="utf-8",
    )
    chat_provider = client.post(
        "/providers",
        json={
            "name": "Chat Action CLI",
            "command": sys.executable,
            "args": [str(chat_script)],
            "read_only_args": [str(chat_script)],
        },
    )
    assert chat_provider.status_code == 201, chat_provider.text
    provider_id = chat_provider.json()["id"]
    consent = client.patch("/project", json={"remote_consents": [provider_id]})
    assert consent.status_code == 200, consent.text

    chat = client.post(
        "/chats",
        json={"title": "Plan module", "provider_id": provider_id},
    ).json()
    client.post(f"/chats/{chat['id']}/messages", json={"text": "создай модуль"})
    final = None
    for _ in range(300):
        time.sleep(0.2)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    assert final is not None
    message = final["messages"][-1]
    assert len(message["actions"]) == 1, message
    action_row = message["actions"][0]
    assert action_row["type"] == "plan_module"
    assert action_row["payload"]["planner_provider"] == planner_id

    approved = client.post(
        f"/chats/{chat['id']}/actions/{action_row['id']}",
        json={"decision": "approve"},
    )
    assert approved.status_code == 200, approved.text
    updated = approved.json()["messages"][-1]["actions"][0]
    assert updated["status"] == "approved", updated
    assert updated["result"]["module"] == "Chat Billing"
    assert updated["result"]["tasks"] == 2
    assert updated["result"]["task_id"].startswith("task_")

    created = [
        task for task in client.get("/tasks").json() if task["module"] == "Chat Billing"
    ]
    assert len(created) == 2
    assert any(task["depends_on"] for task in created)


def test_chat_project_profile_setup_marks_project_ready(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    assert client.post("/project/open", json={"path": str(game)}).status_code == 200
    assert client.get("/project").json()["project"]["setup_needed"] is True

    _, actions = _parse_actions(
        """Настраиваю проект.
```kova-action
{"action":"update_project_profile","kind":"game","summary":"Tic-tac-toe MVP","stack":{"language":"TypeScript","framework":"Vite"},"validation":{"test":"npm test","build":"npm run build"},"packs":["web-core"]}
```"""
    )
    action = _enrich_actions(game / ".hub", actions)[0]
    assert action["preview"]["changes"]
    result = _execute_action(game / ".hub", action)
    assert result["setup_needed"] is False
    project = client.get("/project").json()["project"]
    assert project["setup_needed"] is False


def test_chat_update_task_can_be_undone(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    assert client.post("/project/open", json={"path": str(game)}).status_code == 200
    task = client.post(
        "/tasks",
        json={
            "title": "Game",
            "type": "code",
            "module": "Old",
            "criteria": ["Old criterion"],
        },
    ).json()

    script = tmp_path / "emit_update.py"
    script.write_text(
        "print('Обновляю задачу.')\n"
        "print('```kova-action')\n"
        f"print('{{\"action\":\"update_task\",\"task_id\":\"{task['id']}\","
        "\"module\":\"New module\",\"criteria\":[\"New criterion\"]}')\n"
        "print('```')\n",
        encoding="utf-8",
    )
    provider = client.post(
        "/providers",
        json={
            "name": "Update Action CLI",
            "command": sys.executable,
            "args": [str(script)],
            "read_only_args": [str(script)],
        },
    ).json()
    consent = client.patch("/project", json={"remote_consents": [provider["id"]]})
    assert consent.status_code == 200, consent.text
    chat = client.post(
        "/chats",
        json={"title": "Update action", "provider_id": provider["id"]},
    ).json()
    client.post(f"/chats/{chat['id']}/messages", json={"text": "обнови задачу"})
    final = None
    for _ in range(300):
        time.sleep(0.2)
        final = client.get(f"/chats/{chat['id']}").json()
        if final["status"] != "running":
            break
    assert final is not None
    action = final["messages"][-1]["actions"][0]
    assert action["preview"]["criteria"]["added"] == ["New criterion"]

    approved = client.post(
        f"/chats/{chat['id']}/actions/{action['id']}",
        json={"decision": "approve"},
    )
    assert approved.status_code == 200, approved.text
    updated = next(
        row for row in client.get("/tasks").json() if row["id"] == task["id"]
    )
    assert updated["module"] == "New module"
    assert [item["text"] for item in updated["criteria"]] == ["New criterion"]

    undone = client.post(
        f"/chats/{chat['id']}/actions/{action['id']}/undo",
    )
    assert undone.status_code == 200, undone.text
    restored = next(
        row for row in client.get("/tasks").json() if row["id"] == task["id"]
    )
    assert restored["module"] == "Old"
    assert [item["text"] for item in restored["criteria"]] == ["Old criterion"]
