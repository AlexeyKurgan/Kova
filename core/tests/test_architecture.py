from pathlib import Path

from fastapi.testclient import TestClient

from kova_core import architecture
from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def make_project(root: Path) -> None:
    files = {
        "src/shared/ui/Button.tsx": "export function Button() { return <button />; }\n",
        "src/shared/ui/Bad.tsx": "import { auth } from '../../features/auth/auth';\nexport const Bad = auth;\n",
        "src/features/auth/auth.ts": "import { db } from '../../db/client';\nexport const auth = db;\n",
        "src/features/auth/index.ts": "export const auth = {};\n",
        "src/features/auth/private.ts": "export const secret = 1;\n",
        "src/features/cart/Cart.ts": "import { secret } from '../auth/private';\nexport const cart = secret;\n",
        "src/db/client.ts": "export const db = {};\n",
        "src/features/auth/auth.test.ts": "import { db } from '../../db/client';\ntest('x', () => {});\n",
    }
    for relative, text in files.items():
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")


def test_architecture_rules_detect_forbidden_edges(tmp_path: Path) -> None:
    root = tmp_path / "web"
    root.mkdir()
    make_project(root)
    hub = root / ".hub"
    hub.mkdir()
    rules = architecture.save(
        hub,
        {
            "layers": {
                "shared": ["src/shared"],
                "features": ["src/features"],
                "db": ["src/db"],
            },
            "forbidden": [
                {"from": "shared", "to": "features", "reason": "shared cannot import a feature"},
                {"from": "features", "to": "db", "reason": "use a repository"},
            ],
            "public_api": {
                "src/features/auth": ["src/features/auth/index.ts"],
            },
            "ownership": {
                "src/features/auth": "team-auth",
            },
            "ignore": ["**/*.test.*"],
        },
    )
    assert rules["layers"]["shared"] == ["src/shared"]
    report = architecture.check(root)
    assert report["enabled"] is True
    pairs = {(row["source_layer"], row["target_layer"]) for row in report["violations"]}
    assert ("shared", "features") in pairs
    assert ("features", "db") in pairs
    assert any(
        row["kind"] == "public_api" and row["path"] == "src/features/cart/Cart.ts"
        for row in report["violations"]
    )
    assert "src/features/cart/Cart.ts" in report["unowned"]
    assert all("test" not in row["path"] for row in report["violations"])
    text = architecture.context_text(hub)
    assert "Архитектурные правила" in text
    assert "shared -> features" in text
    assert "Нарушения" in text

    from kova_core import quality_gate
    from kova_core.domain.task import Task

    task = Task(title="Shared UI", allowed_paths=["src/shared/"])
    report = quality_gate.build_run_report(
        hub,
        task,
        {
            "id": "run_arch",
            "task_id": task.id,
            "changes": [
                {
                    "path": "src/shared/ui/Bad.tsx",
                    "status": "modified",
                    "size": 50,
                    "additions": 1,
                    "deletions": 1,
                }
            ],
        },
    )
    assert "architecture" in {item["kind"] for item in report["violations"]}
    assert "architecture" in {
        item["kind"]
        for row in report["files"]
        for item in row["violations"]
    }


def test_architecture_api_roundtrip(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "web"
    game.mkdir()
    make_project(game)
    client.post("/project/open", json={"path": str(game)})
    empty = client.get("/architecture").json()
    assert empty["exists"] is False
    saved = client.put(
        "/architecture",
        json={
            "layers": {"shared": ["src/shared"], "features": ["src/features"]},
            "forbidden": [{"from": "shared", "to": "features"}],
        },
    )
    assert saved.status_code == 200
    assert (game / ".hub" / "architecture.json").is_file()
    check = client.get("/architecture/check").json()
    assert check["count"] >= 1
    loaded = client.get("/architecture").json()
    assert loaded["rules"]["forbidden"][0]["from"] == "shared"
