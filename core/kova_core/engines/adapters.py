"""Engine adapters: deterministic project layout and pipeline hints.

Adapters do not run builds by themselves. They define where source and
generated files live, which project markers to trust, and which recipes are
available for the current engine/task. The agent receives a compact context;
the UI can show the same information.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

BLENDER_ASSET_TYPES = {"model", "animation", "texture", "effect", "export"}

ENGINE_SPECS: dict[str, dict[str, Any]] = {
    "generic": {
        "label": "Generic",
        "source_roots": ["src", "scripts", "docs"],
        "generated_roots": ["build", "dist"],
        "markers": ["README.md", "package.json"],
        "rules": [
            "Держи исходники в src/ или scripts/, документы — в docs/.",
            "Сгенерированные файлы не редактируй вручную.",
        ],
        "recipes": [],
    },
    "web": {
        "label": "Web",
        "source_roots": ["src", "app", "pages", "components", "public"],
        "generated_roots": ["dist", "build", ".next", "node_modules"],
        "markers": ["package.json", "vite.config.ts", "next.config.js", "next.config.mjs"],
        "rules": [
            "Следуй структуре фреймворка из package.json.",
            "Страницы и компоненты держи в src/, статические файлы — в public/.",
            "SEO-страницы должны рендериться на сервере или статически, не только в клиенте.",
        ],
        "recipes": [
            {"id": "install", "label": "Установить зависимости", "command": "npm install"},
            {"id": "build", "label": "Собрать проект", "command": "npm run build"},
            {"id": "test", "label": "Тесты", "command": "npm test"},
            {"id": "dev", "label": "Dev-сервер", "command": "npm run dev"},
        ],
    },
    "blender": {
        "label": "Blender asset",
        "source_roots": ["Blender/ModelScripts", "Blender/Reference"],
        "generated_roots": ["Blender/Models", "Blender/Checks", "Blender/Drafts", "Blender/Archives"],
        "markers": ["Blender/.kova.blender.json", "assets"],
        "rules": [
            "Исходник модели — Blender/ModelScripts/<Model>/<Model>.py.",
            "Готовые экспорты — Blender/Models, проверки и рендеры — Blender/Checks.",
            "Скрипт идемпотентен; объекты называются <Model>_*.",
            "Не редактируй сгенерированные .blend/.fbx/.glb вручную.",
        ],
        "recipes": [
            {"id": "build", "label": "Blender: скрипт + QA + превью", "command": "POST /blender/build"},
            {"id": "export", "label": "Экспорт FBX/GLB", "command": "export_asset.py --preset <engine>"},
        ],
    },
    "roblox": {
        "label": "Roblox",
        "source_roots": ["src", "ServerScriptService", "ReplicatedStorage", "StarterPlayer", "StarterGui"],
        "generated_roots": ["build", "place.rbxlx", "default.project.json"],
        "markers": ["default.project.json", "*.rbxlx", "*.rbxl", "src", "ServerScriptService"],
        "rules": [
            "Серверная логика — ServerScriptService, общие модули — ReplicatedStorage, клиент — StarterPlayer.",
            "Если проект на Rojo, соблюдай маппинг default.project.json; не дублируй файлы в Studio вручную.",
            "Модели подключай через assets/ и ReplicatedStorage/Assets, не создавай меши кодом без необходимости.",
            "Проверяй изменения через Roblox Studio bridge, а не только по тексту Luau.",
        ],
        "recipes": [
            {"id": "place", "label": "Собрать place", "command": "Roblox place builder"},
            {"id": "studio", "label": "Проверить в Studio", "command": "Roblox Studio bridge"},
        ],
    },
    "unity": {
        "label": "Unity",
        "source_roots": ["Assets/Scripts", "Assets/Editor", "Assets/Tests", "Assets/Art", "Assets/Scenes"],
        "generated_roots": ["Library", "Temp", "Logs", "Builds"],
        "markers": ["ProjectSettings/ProjectVersion.txt", "Packages/manifest.json", "Assets"],
        "rules": [
            "Код — в Assets/Scripts, редакторские инструменты — в Assets/Editor, тесты — в Assets/Tests.",
            "Не редактируй Library, Temp и Logs.",
            "Учитывай asmdef, версию Unity и render pipeline из ProjectSettings.",
            "Модели из Blender импортируй в Assets/Art, не смешивай с исходниками .blend.",
        ],
        "recipes": [
            {"id": "compile", "label": "Unity batch compile", "command": "Unity -batchmode -quit -projectPath ."},
            {"id": "test", "label": "Unity tests", "command": "Unity -batchmode -runTests"},
        ],
    },
    "godot": {
        "label": "Godot",
        "source_roots": ["src", "scenes", "assets", "addons"],
        "generated_roots": [".godot", "build", "export"],
        "markers": ["project.godot", "export_presets.cfg"],
        "rules": [
            "Сцены — scenes/, скрипты — src/, ресурсы — assets/.",
            "Не редактируй .godot и сгенерированные импорты.",
            "Проверяй через headless Godot или project.godot, если доступно.",
        ],
        "recipes": [
            {"id": "check", "label": "Godot headless check", "command": "godot --headless --path . --quit"},
            {"id": "export", "label": "Экспорт", "command": "godot --headless --export-release"},
        ],
    },
    "unreal": {
        "label": "Unreal",
        "source_roots": ["Source", "Content", "Config", "Plugins"],
        "generated_roots": ["Binaries", "Intermediate", "Saved", "DerivedDataCache"],
        "markers": ["*.uproject", "Source", "Content"],
        "rules": [
            "C++ — Source/, контент — Content/, конфигурация — Config/.",
            "Не редактируй Binaries, Intermediate, Saved и DerivedDataCache.",
            "Учитывай .uproject и плагины проекта.",
        ],
        "recipes": [
            {"id": "build", "label": "Unreal build", "command": "RunUAT BuildCookRun"},
        ],
    },
    "rpgmaker": {
        "label": "RPG Maker",
        "source_roots": ["data", "js", "img", "audio"],
        "generated_roots": ["save", "temp"],
        "markers": ["Game.rpgproject", "data", "js"],
        "rules": [
            "Данные — data/, плагины — js/plugins/, ресурсы — img/ и audio/.",
        ],
        "recipes": [],
    },
}

ALIASES = {
    "web": "web",
    "godot": "godot",
    "unity": "unity",
    "unreal": "unreal",
    "roblox": "roblox",
    "blender": "blender",
    "rpgmaker": "rpgmaker",
    "generic": "generic",
}


def engine_spec(engine: str) -> dict[str, Any]:
    return ENGINE_SPECS.get(ALIASES.get(engine, "generic"), ENGINE_SPECS["generic"])


def detect_markers(project_dir: Path, patterns: list[str]) -> list[str]:
    found: list[str] = []
    for pattern in patterns:
        try:
            matches = list(project_dir.glob(pattern))
        except (OSError, ValueError):
            matches = []
        for match in matches[:3]:
            try:
                relative = match.relative_to(project_dir).as_posix()
            except ValueError:
                continue
            if relative not in found:
                found.append(relative)
    return found


def pipeline_for(task: Any, project: Any, project_dir: Path | None = None) -> dict[str, Any]:
    task_type = str(getattr(getattr(task, "type", None), "value", ""))
    engine = str(getattr(getattr(project, "engine", None), "value", "generic"))
    if task_type in {"design", "document"}:
        spec = engine_spec("generic")
        pipeline_id = "document"
        label = "Документ"
        rules = [
            "Работай с Markdown в docs/.",
            "Не меняй игровой код и ассеты в этой задаче.",
        ]
        roots = ["docs"]
        generated: list[str] = []
        recipes: list[dict[str, str]] = []
    elif task_type in BLENDER_ASSET_TYPES or (task_type == "level" and engine == "blender"):
        spec = engine_spec("blender")
        pipeline_id = "blender-asset"
        label = "Blender asset"
        rules = list(spec["rules"])
        roots = list(spec["source_roots"])
        generated = list(spec["generated_roots"])
        recipes = list(spec["recipes"])
    else:
        spec = engine_spec(engine)
        pipeline_id = f"{engine}-code"
        label = "Blender code" if engine == "blender" else spec["label"]
        rules = list(spec["rules"])
        roots = list(spec["source_roots"])
        generated = list(spec["generated_roots"])
        recipes = list(spec["recipes"])
        if engine == "blender":
            rules.append(
                "Это кодовая задача в Blender-проекте: не используй Blender/ModelScripts, "
                "если задача явно не про Blender addon/bpy."
            )
            roots = ["src", "scripts", "Blender/Addons"]
    return {
        "id": pipeline_id,
        "label": label,
        "engine": engine,
        "source_roots": roots,
        "generated_roots": generated,
        "rules": rules,
        "recipes": recipes,
        "markers": detect_markers(project_dir, list(spec.get("markers") or []))
        if project_dir is not None
        else [],
    }


def context_text(hub: Path, task: Any, project: Any) -> str:
    project_dir = hub.parent.resolve()
    pipeline = pipeline_for(task, project, project_dir)
    lines = [
        "## Пайплайн задачи",
        f"- {pipeline.get('label')} · {pipeline.get('id')}",
        "- Исходники: " + ", ".join(str(item) for item in pipeline.get("source_roots") or []),
    ]
    if pipeline.get("generated_roots"):
        lines.append(
            "- Сгенерированное/не редактировать: "
            + ", ".join(str(item) for item in pipeline.get("generated_roots") or [])
        )
    if pipeline.get("markers"):
        lines.append("- Маркеры проекта: " + ", ".join(str(item) for item in pipeline["markers"]))
    if pipeline.get("rules"):
        lines.append("- Правила:")
        lines.extend(f"  - {rule}" for rule in pipeline["rules"])
    if pipeline.get("recipes"):
        lines.append("- Рецепты (не запускай без необходимости):")
        lines.extend(
            f"  - {recipe.get('label')}: {recipe.get('command')}"
            for recipe in pipeline["recipes"]
        )
    return "\n".join(lines)


def public_pipeline(hub: Path, task: Any, project: Any) -> dict[str, Any]:
    return pipeline_for(task, project, hub.parent.resolve())
