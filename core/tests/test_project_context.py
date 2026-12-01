from pathlib import Path

from kova_core.project_context import links_guide, prompt_context
from kova_core.storage.hub import create_hub


def test_prompt_context_maps_project_and_finds_docs(tmp_path: Path) -> None:
    root = tmp_path / "shop"
    root.mkdir()
    (root / "README.md").write_text(
        "# Shop\n\nНебольшой магазин на Next.js.\n", encoding="utf-8"
    )
    (root / "docs").mkdir()
    (root / "docs" / "SETUP.md").write_text(
        "# Запуск\n\nСначала выполни npm install, затем npm run dev.\n\n"
        "## Переменные окружения\n\nСкопируй .env.example в .env.\n",
        encoding="utf-8",
    )
    (root / "package.json").write_text(
        '{"name":"shop","scripts":{"dev":"next dev"}}', encoding="utf-8"
    )
    hub = create_hub(root, "Shop")

    text = prompt_context(hub, "как запустить проект и настроить окружение?")
    assert "Карта проекта" in text
    assert "docs/SETUP.md" in text
    assert "npm install" in text
    assert ".env.example" in text


def test_prompt_context_falls_back_to_readme(tmp_path: Path) -> None:
    root = tmp_path / "game"
    root.mkdir()
    (root / "README.md").write_text(
        "# Game\n\nЭто тестовый проект Godot.\n", encoding="utf-8"
    )
    hub = create_hub(root, "Game")

    text = prompt_context(hub, "привет")
    assert "README.md" in text
    assert "тестовый проект" in text


def test_links_guide_lists_valid_targets() -> None:
    text = links_guide()
    assert "kova://docs/readiness" in text
    assert "kova://screen/agents" in text
    assert "kova://video/readiness" in text
