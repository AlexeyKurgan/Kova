import pytest

from kova_core import skill_import


def test_preview_detects_mit_license(monkeypatch) -> None:
    monkeypatch.setattr(
        skill_import,
        "_fetch",
        lambda url: (
            "Example Skill",
            "# Example Skill\n\nUse this skill carefully.\n\nMIT License\n\nPermission is hereby granted, free of charge.",
        ),
    )
    data = skill_import.preview("https://example.com/SKILL.md")
    assert data["name"] == "Example Skill"
    assert data["license"] == "MIT"
    assert "Example Skill" in data["content_preview"]
    assert not data["warnings"]


def test_preview_warns_when_license_is_missing(monkeypatch) -> None:
    monkeypatch.setattr(
        skill_import,
        "_fetch",
        lambda url: ("No License", "# No License\n\nSome text."),
    )
    data = skill_import.preview("https://example.com/skill.md")
    assert data["license"] == ""
    assert data["warnings"]


def test_import_requires_confirmation() -> None:
    with pytest.raises(ValueError):
        skill_import.import_skill("https://example.com/SKILL.md", confirm=False)


def test_import_saves_skill(monkeypatch) -> None:
    captured = {}
    monkeypatch.setattr(
        skill_import,
        "_fetch",
        lambda url: ("Imported Skill", "# Imported Skill\n\nMIT License\n\nPermission is hereby granted, free of charge."),
    )

    def fake_create(payload):
        captured.update(payload)
        return {"id": "skill_x", **payload}

    monkeypatch.setattr(skill_import.skills, "create_skill", fake_create)
    row = skill_import.import_skill("https://example.com/SKILL.md", confirm=True)
    assert row["name"] == "Imported Skill"
    assert captured["category"] == "general"
    assert "MIT" in captured["description"]
