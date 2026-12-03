import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core import dependency_policy
from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def make_project(root: Path) -> None:
    (root / "src").mkdir(parents=True)
    (root / "src" / "app.ts").write_text(
        "import React from 'react';\nimport { Button } from './button';\n"
        "export const app = React.createElement(Button);\n",
        encoding="utf-8",
    )
    (root / "src" / "button.ts").write_text(
        "export const Button = () => null;\n",
        encoding="utf-8",
    )
    (root / "package.json").write_text(
        json.dumps(
            {
                "dependencies": {
                    "react": "^19.0.0",
                    "left-pad": "^1.3.0",
                    "gpl-thing": "^1.0.0",
                },
                "devDependencies": {"typescript": "^5.6.0"},
            }
        ),
        encoding="utf-8",
    )
    for name, license_value in [
        ("react", "MIT"),
        ("left-pad", "MIT"),
        ("gpl-thing", "GPL-3.0"),
    ]:
        target = root / "node_modules" / name
        target.mkdir(parents=True)
        (target / "package.json").write_text(
            json.dumps({"version": "1.0.0", "license": license_value}),
            encoding="utf-8",
        )


def test_offline_dependency_policy(tmp_path: Path) -> None:
    root = tmp_path / "web"
    root.mkdir()
    make_project(root)
    report = dependency_policy.analyze(root)
    assert report["enabled"] is True
    assert report["missing_lockfile"] is True
    assert report["counts"]["production"] == 3
    rows = {row["name"]: row for row in report["dependencies"]}
    assert rows["react"]["license_status"] == "ok"
    assert rows["react"]["size_bytes"] > 0
    assert report["counts"]["total_size_mb"] >= 0
    assert rows["gpl-thing"]["license_status"] == "attention"
    assert rows["left-pad"]["used"] is False
    kinds = {risk["kind"] for risk in report["risks"]}
    assert "lockfile" in kinds
    assert "license" in kinds
    assert "unused" in kinds
    text = dependency_policy.context_text(root)
    assert "Зависимости" in text
    assert "left-pad" in text


def test_dependency_api_and_audit(tmp_path: Path, monkeypatch) -> None:
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "web"
    game.mkdir()
    make_project(game)
    client.post("/project/open", json={"path": str(game)})
    report = client.get("/dependencies").json()
    assert report["risk_count"] >= 1

    def fake_run(*args, **kwargs):
        return subprocess.CompletedProcess(
            args=args,
            returncode=1,
            stdout=json.dumps(
                {
                    "metadata": {
                        "vulnerabilities": {
                            "info": 0,
                            "low": 1,
                            "moderate": 0,
                            "high": 0,
                            "critical": 0,
                        }
                    }
                }
            ),
            stderr="",
        )

    monkeypatch.setattr(dependency_policy.subprocess, "run", fake_run)
    audit = client.post("/dependencies/audit", json={"timeout": 10})
    assert audit.status_code == 200
    body = audit.json()
    assert body["ok"] is True
    assert body["total"] == 1
    assert body["vulnerabilities"]["low"] == 1
