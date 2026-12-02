from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.agents.role_presets import list_presets
from kova_core.agents.routing import get_role
from kova_core.api.server import create_app


def test_four_builtin_roles_are_available() -> None:
    presets = list_presets()
    assert {row["id"] for row in presets} == {
        "preset_architect",
        "preset_developer",
        "preset_reviewer",
        "preset_security",
    }
    architect = get_role("preset_architect")
    assert architect is not None
    assert architect["builtin"] is True
    assert "module boundaries" in architect["prompt"]
    security = get_role("preset_security")
    assert security is not None
    assert "CSRF" in security["prompt"]
    assert get_role("missing-role") is None


def test_role_presets_api(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    client = TestClient(create_app())
    rows = client.get("/ai/role-presets")
    assert rows.status_code == 200
    names = [row["name"] for row in rows.json()]
    assert names == ["Архитектор", "Разработчик", "Ревьюер", "Безопасность"]
