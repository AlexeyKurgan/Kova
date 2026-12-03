import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core import quality_gate
from kova_core.api.server import create_app
from kova_core.domain.task import Task
from kova_core.storage.projects import read_active_hub


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def test_run_report_flags_junk_boundaries_and_budget(tmp_path: Path) -> None:
    root = tmp_path / "game"
    (root / "src").mkdir(parents=True)
    (root / "docs").mkdir()
    (root / "node_modules" / "pkg").mkdir(parents=True)
    (root / "src" / "app.tsx").write_text("export const app = 1\n", encoding="utf-8")
    (root / "src" / "app.tsx.bak").write_text("old\n", encoding="utf-8")
    (root / "docs" / "README.md").write_text("# Readme\n", encoding="utf-8")
    (root / "node_modules" / "pkg" / "index.js").write_text("x\n", encoding="utf-8")
    (root / "empty.txt").write_text("", encoding="utf-8")
    (root / "public").mkdir()
    (root / "public" / "logo copy (1).png").write_bytes(b"png")
    hub = root / ".hub"
    hub.mkdir()

    task = Task(title="Storefront", allowed_paths=["src/", "docs/"])
    run = {
        "id": "run_test",
        "task_id": task.id,
        "changes": [
            {"path": "src/app.tsx", "status": "modified", "size": 21, "additions": 3, "deletions": 1},
            {"path": "src/app.tsx.bak", "status": "added", "size": 4, "additions": 1},
            {"path": "node_modules/pkg/index.js", "status": "added", "size": 2, "additions": 1},
            {"path": "empty.txt", "status": "added", "size": 0, "additions": 0},
            {"path": "public/logo copy (1).png", "status": "added", "size": 3, "binary": True},
            {"path": "scripts/helper.py", "status": "added", "size": 5, "additions": 1},
            {"path": "package.json", "status": "modified", "size": 80, "additions": 2, "deletions": 1},
        ],
    }
    report = quality_gate.build_run_report(hub, task, run)
    assert report["status"] == "blocked"
    files = {row["path"]: row for row in report["files"]}
    assert "junk_backup" in {item["kind"] for item in files["src/app.tsx.bak"]["violations"]}
    assert files["src/app.tsx.bak"]["boundary"] == "allowed"
    assert files["scripts/helper.py"]["boundary"] == "outside"
    assert files["node_modules/pkg/index.js"]["location"] == "forbidden"
    assert "junk_empty" in {item["kind"] for item in files["empty.txt"]["violations"]}
    assert "junk_copy" in {item["kind"] for item in files["public/logo copy (1).png"]["violations"]}
    assert report["summary"]["blocked"] >= 1
    assert report["summary"]["boundaries"] >= 1
    assert report["summary"]["dependencies"] == 1
    assert "dependency_change" in {item["kind"] for item in files["package.json"]["violations"]}
    assert report["budget"]["files"] == 7
    assert report["rules_exists"] is False


def test_unrequested_deletions_and_split_task(tmp_path: Path) -> None:
    root = tmp_path / "project"
    (root / "src").mkdir(parents=True)
    hub = root / ".hub"
    hub.mkdir()
    task = Task(title="Update the hero card", allowed_paths=["src/"])
    changes = [
        {
            "path": f"src/file{index}.ts",
            "status": "modified",
            "size": 10,
            "additions": 1,
            "deletions": 0,
        }
        for index in range(5)
    ]
    changes.append(
        {
            "path": "src/old.ts",
            "status": "deleted",
            "size": 0,
            "previous_size": 10,
            "additions": 0,
            "deletions": 10,
        }
    )
    report = quality_gate.build_run_report(
        hub,
        task,
        {"id": "run_delete", "task_id": task.id, "changes": changes},
    )
    kinds = {item["kind"] for item in report["violations"]}
    assert "unrequested_deletion" in kinds
    quality_gate.save_rules(root, {"budgets": {"maxFiles": 2, "maxLines": 10}})
    split = quality_gate.build_run_report(
        hub,
        task,
        {"id": "run_split", "task_id": task.id, "changes": changes},
    )
    assert "split_task" in {item["kind"] for item in split["violations"]}
    removing = Task(title="Remove the old hero card", allowed_paths=["src/"])
    allowed = quality_gate.build_run_report(
        hub,
        removing,
        {"id": "run_remove", "task_id": removing.id, "changes": changes},
    )
    assert "unrequested_deletion" not in {
        item["kind"] for item in allowed["violations"]
    }


def test_unity_meta_checks(tmp_path: Path) -> None:
    from kova_core.domain.enums import Engine
    from kova_core.domain.project import Project
    from kova_core.storage.projects import save_project

    root = tmp_path / "unity"
    (root / "Assets" / "Kova").mkdir(parents=True)
    (root / "Assets" / "Kova" / "hero.fbx").write_bytes(b"fbx")
    hub = root / ".hub"
    hub.mkdir()
    save_project(hub, Project(name="Unity", engine=Engine.unity))
    task = Task(title="Hero import", allowed_paths=["Assets/"])
    changes = [
        {
            "path": "Assets/Kova/hero.fbx",
            "status": "added",
            "size": 3,
            "additions": 0,
            "deletions": 0,
        }
    ]
    missing = quality_gate.build_run_report(
        hub, task, {"id": "run_meta", "task_id": task.id, "changes": changes}
    )
    assert "unity_meta_missing" in {
        item["kind"] for item in missing["violations"]
    }
    (root / "Assets" / "Kova" / "hero.fbx.meta").write_text("meta", encoding="utf-8")
    ok = quality_gate.build_run_report(
        hub, task, {"id": "run_meta", "task_id": task.id, "changes": changes}
    )
    assert "unity_meta_missing" not in {
        item["kind"] for item in ok["violations"]
    }
    meta_change = [
        {
            "path": "Assets/Kova/hero.fbx.meta",
            "status": "deleted",
            "size": 0,
            "previous_size": 4,
            "additions": 0,
            "deletions": 1,
        }
    ]
    orphan = quality_gate.build_run_report(
        hub, task, {"id": "run_meta", "task_id": task.id, "changes": meta_change}
    )
    assert "unity_meta_orphan" in {
        item["kind"] for item in orphan["violations"]
    }


def test_rules_roundtrip_and_prompt_context(tmp_path: Path) -> None:
    root = tmp_path / "project"
    root.mkdir()
    hub = root / ".hub"
    hub.mkdir()
    rules = quality_gate.load_rules(root)
    assert "docs" in rules["folders"]["docs"]
    saved = quality_gate.save_rules(
        root,
        {
            "folders": {"docs": ["docs", "manual"]},
            "budgets": {"maxFiles": 3, "maxLines": 40},
        },
    )
    assert saved["folders"]["docs"] == ["docs", "manual"]
    assert saved["budgets"]["maxFiles"] == 3
    assert (root / "project.rules.json").is_file()
    task = Task(title="Docs", allowed_paths=["docs/"], forbidden_paths=["src/generated/"])
    text = quality_gate.prompt_context(hub, task)
    assert "manual" in text
    assert "docs/" in text
    assert "src/generated/" in text
    assert "40" in text


def test_hygiene_scan_finds_duplicates_empty_dirs_and_assets(tmp_path: Path) -> None:
    root = tmp_path / "project"
    (root / "src").mkdir(parents=True)
    (root / "assets").mkdir()
    (root / "docs").mkdir()
    (root / "src" / "one.ts").write_text("export const value = 42\n", encoding="utf-8")
    (root / "src" / "two.ts").write_text("export const value = 42\n", encoding="utf-8")
    (root / "src" / "notes.bak").write_text("old\n", encoding="utf-8")
    (root / "assets" / "hero.png").write_bytes(b"hero")
    (root / "docs" / "empty").mkdir()
    hub = root / ".hub"
    hub.mkdir()

    report = quality_gate.hygiene_scan(hub)
    kinds = {row["kind"] for row in report["findings"]}
    assert "junk_backup" in kinds
    assert "duplicate" in kinds
    assert "empty_dir" in kinds
    assert "unmanaged_asset" in kinds
    assert report["summary"]["duplicates"] >= 1
    assert "docs/empty" in report["empty_dirs"]
    assert "assets/hero.png" in report["unmanaged_assets"]


def test_quality_gate_api_rules_and_trash(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    rules = client.get("/quality-gate/rules")
    assert rules.status_code == 200
    assert rules.json()["exists"] is False
    saved = client.put(
        "/quality-gate/rules",
        json={"folders": {"docs": ["docs"]}, "budgets": {"maxFiles": 10}},
    )
    assert saved.status_code == 200
    assert (game / "project.rules.json").is_file()
    assert client.get("/quality-gate/rules").json()["rules"]["budgets"]["maxFiles"] == 10

    junk = game / "debug.log"
    junk.write_text("log\n", encoding="utf-8")
    report = client.post("/quality-gate/scan").json()
    assert any(row["path"] == "debug.log" for row in report["findings"])

    from kova_core.security import trash as trash_module

    def fake_move(path: Path) -> dict:
        path.unlink()
        return {"ok": True, "method": "test"}

    monkeypatch.setattr(trash_module, "move_to_trash", fake_move)
    trashed = client.post("/quality-gate/trash", json={"paths": ["debug.log"]})
    assert trashed.status_code == 200
    assert trashed.json()["moved"] == 1
    assert not junk.exists()


def test_selective_apply_keeps_unselected_files(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()

    import subprocess

    def git(*args: str) -> None:
        subprocess.run(
            ["git", *args],
            cwd=str(game),
            check=True,
            capture_output=True,
            text=True,
        )

    git("init")
    (game / "readme.txt").write_text("base\n", encoding="utf-8")
    git("add", "readme.txt")
    git(
        "-c",
        "user.email=test@example.com",
        "-c",
        "user.name=Test",
        "commit",
        "-m",
        "init",
    )
    client.post("/project/open", json={"path": str(game)})
    client.patch("/project", json={"isolation": "worktree"})
    task = client.post("/tasks", json={"title": "Two files"}).json()
    provider = client.post(
        "/providers",
        json={
            "name": "Writer",
            "command": sys.executable,
            "args": [
                "-c",
                "from pathlib import Path; Path('keep.txt').write_text('keep'); Path('drop.txt').write_text('drop')",
            ],
        },
    ).json()
    run = client.post(
        "/ai/runs",
        json={"task_id": task["id"], "provider": provider["id"]},
    ).json()
    final = run
    for _ in range(300):
        time.sleep(0.2)
        final = client.get(f"/ai/runs/{run['id']}").json()
        if final["status"] not in {"queued", "running"}:
            break
    assert final["status"] == "succeeded"
    assert final["quality"] is not None
    assert {row["path"] for row in final["quality"]["files"]} == {"keep.txt", "drop.txt"}

    applied = client.post(
        f"/ai/runs/{run['id']}/apply-worktree",
        json={"paths": ["keep.txt"]},
    )
    assert applied.status_code == 200, applied.text
    body = applied.json()
    assert body["worktree_applied"] == 1
    assert body["worktree_applied_at"] == ""
    assert body["worktree_pending"] == 1
    assert body["worktree_applied_paths"] == ["keep.txt"]
    assert (game / "keep.txt").is_file()
    assert not (game / "drop.txt").exists()
    assert Path(body["worktree_path"]).is_dir()

    rejected = client.post(
        f"/ai/runs/{run['id']}/apply-worktree",
        json={"rejected": ["drop.txt"]},
    )
    assert rejected.status_code == 200, rejected.text
    body = rejected.json()
    assert body["worktree_pending"] == 0
    assert body["worktree_applied_at"]
    assert body["worktree_rejected_paths"] == ["drop.txt"]
    assert not (game / "drop.txt").exists()
    assert not Path(body["worktree_path"]).exists()

    unknown = client.post(
        f"/ai/runs/{run['id']}/apply-worktree",
        json={"paths": ["missing.txt"]},
    )
    assert unknown.status_code == 400


def test_task_boundaries_are_persisted_and_in_capsule(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    client.post("/project/open", json={"path": str(game)})
    task = client.post(
        "/tasks",
        json={
            "title": "Boundaries",
            "allowed_paths": ["src/"],
            "forbidden_paths": ["src/generated/"],
        },
    )
    assert task.status_code == 201, task.text
    body = task.json()
    assert body["allowed_paths"] == ["src/"]
    assert body["forbidden_paths"] == ["src/generated/"]
    capsule = client.post(f"/tasks/{body['id']}/capsule")
    assert capsule.status_code == 200, capsule.text
    text = capsule.json()["text"]
    assert "Разрешённые пути" in text
    assert "src/generated/" in text
    hub = read_active_hub()
    assert hub is not None
