"""Project readiness: what the folder is and what it needs to run.

Kova itself ships with its own runtime. This module only inspects the user's
project so the UI can explain which external tools and dependency steps the
project needs. It never installs anything.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from functools import lru_cache
from pathlib import Path
from typing import Any

TOOL_URLS = {
    "node": "https://nodejs.org/en/download",
    "npm": "https://docs.npmjs.com/downloading-and-installing-node-js-and-npm",
    "pnpm": "https://pnpm.io/installation",
    "yarn": "https://classic.yarnpkg.com/lang/en/docs/install/",
    "bun": "https://bun.sh/docs/installation",
    "python": "https://www.python.org/downloads/",
    "git": "https://git-scm.com/download/win",
    "dotnet": "https://dotnet.microsoft.com/download",
    "godot": "https://godotengine.org/download/windows/",
    "rojo": "https://rojo.space/docs/v7/getting-started/installation/",
    "unity": "https://unity.com/download",
    "unreal": "https://www.unrealengine.com/en-US/download",
    "blender": "https://www.blender.org/download/",
    "cargo": "https://rustup.rs/",
    "go": "https://go.dev/dl/",
}

TOOL_NAMES = {
    "node": "Node.js",
    "npm": "npm",
    "pnpm": "pnpm",
    "yarn": "Yarn",
    "bun": "Bun",
    "python": "Python",
    "git": "Git",
    "dotnet": ".NET SDK",
    "godot": "Godot",
    "rojo": "Rojo",
    "unity": "Unity",
    "unreal": "Unreal Engine",
    "blender": "Blender",
    "cargo": "Rust / Cargo",
    "go": "Go",
}

TOOL_PURPOSE = {
    "node": "запускает JavaScript-инструменты и сборку",
    "npm": "ставит зависимости проекта",
    "pnpm": "ставит зависимости проекта",
    "yarn": "ставит зависимости проекта",
    "bun": "ставит зависимости и запускает проект",
    "python": "запускает Python-код и скрипты",
    "git": "нужен для истории, worktree и откатов",
    "dotnet": "собирает и запускает .NET-проект",
    "godot": "открывает и запускает проект Godot",
    "rojo": "синхронизирует Roblox-проект с Studio",
    "unity": "открывает и запускает проект Unity",
    "unreal": "открывает и запускает проект Unreal",
    "blender": "открывает .blend и рендерит сцены",
    "cargo": "собирает Rust-проект",
    "go": "собирает Go-проект",
}

INSTALL_HINTS = {
    "node": "Скачай LTS-установщик и перезапусти Kova.",
    "npm": "Ставится вместе с Node.js.",
    "pnpm": "npm install -g pnpm",
    "yarn": "npm install -g yarn",
    "bun": "powershell -c \"irm bun.sh/install.ps1 | iex\"",
    "python": "Скачай Python 3.11+ и включи «Add python.exe to PATH».",
    "git": "Скачай Git for Windows и перезапусти Kova.",
    "dotnet": "Скачай .NET SDK и перезапусти Kova.",
    "godot": "Скачай Godot 4 и добавь папку с godot.exe в PATH.",
    "rojo": "Скачай Rojo и добавь rojo.exe в PATH.",
    "unity": "Поставь Unity Hub и нужную версию редактора.",
    "unreal": "Поставь Epic Games Launcher и Unreal Engine.",
    "blender": "Скачай Blender и укажи путь в Настройках Kova.",
    "cargo": "Поставь Rust через rustup.",
    "go": "Скачай Go и перезапусти Kova.",
}

TOOL_PURPOSE_EN = {
    "node": "runs JavaScript tools and the build",
    "npm": "installs project dependencies",
    "pnpm": "installs project dependencies",
    "yarn": "installs project dependencies",
    "bun": "installs dependencies and runs the project",
    "python": "runs Python code and scripts",
    "git": "history, worktrees and rollbacks",
    "dotnet": "builds and runs the .NET project",
    "godot": "opens and runs the Godot project",
    "rojo": "syncs the Roblox project with Studio",
    "unity": "opens and runs the Unity project",
    "unreal": "opens and runs the Unreal project",
    "blender": "opens .blend files and renders scenes",
    "cargo": "builds the Rust project",
    "go": "builds the Go project",
}

INSTALL_HINTS_EN = {
    "node": "Download the LTS installer and restart Kova.",
    "npm": "Installed together with Node.js.",
    "pnpm": "npm install -g pnpm",
    "yarn": "npm install -g yarn",
    "bun": "powershell -c \"irm bun.sh/install.ps1 | iex\"",
    "python": "Download Python 3.11+ and enable “Add python.exe to PATH”.",
    "git": "Download Git for Windows and restart Kova.",
    "dotnet": "Download the .NET SDK and restart Kova.",
    "godot": "Download Godot 4 and add the folder with godot.exe to PATH.",
    "rojo": "Download Rojo and add rojo.exe to PATH.",
    "unity": "Install Unity Hub and the required editor version.",
    "unreal": "Install Epic Games Launcher and Unreal Engine.",
    "blender": "Download Blender and set the path in Kova Settings.",
    "cargo": "Install Rust with rustup.",
    "go": "Download Go and restart Kova.",
}

COMMAND_LABELS_EN = {
    "Открыть в Unity Hub": "Open in Unity Hub",
    "Открыть .uproject": "Open .uproject",
    "Открыть в Godot": "Open in Godot",
    "Открыть в RPG Maker": "Open in RPG Maker",
    "Открой проект в RPG Maker": "Open the project in RPG Maker",
    "Запустить Rojo": "Start Rojo",
    "Открыть .blend": "Open .blend",
    "Поставить зависимости": "Install dependencies",
    "Запустить dev-сервер": "Start dev server",
    "Собрать проект": "Build project",
    "Запустить тесты": "Run tests",
    "Создать виртуальное окружение": "Create virtual environment",
    "Активировать окружение": "Activate environment",
    "Восстановить пакеты": "Restore packages",
    "Скачать модули": "Download modules",
}

AUTH_HINTS = {
    "opencode": "opencode auth login",
    "codex": "codex login",
    "claude": "claude auth login",
    "gemini": "gemini",
    "aider": "настрой ключ модели в ~/.aider.conf.yml",
    "goose": "goose configure",
    "qwen": "qwen",
}

STACK_LABELS = {
    "next": "Next.js",
    "nuxt": "Nuxt",
    "astro": "Astro",
    "sveltekit": "SvelteKit",
    "vue": "Vue",
    "react": "React",
    "vite": "Vite",
    "node": "Node.js",
    "django": "Django",
    "fastapi": "FastAPI",
    "flask": "Flask",
    "python": "Python",
    "dotnet": ".NET",
    "godot": "Godot",
    "unity": "Unity",
    "unreal": "Unreal Engine",
    "roblox": "Roblox",
    "blender": "Blender",
    "rpgmaker": "RPG Maker",
    "web": "Web",
    "rust": "Rust",
    "go": "Go",
    "generic": "Без движка",
}

STACK_ENGINES = {
    "next": "web",
    "nuxt": "web",
    "astro": "web",
    "sveltekit": "web",
    "vue": "web",
    "react": "web",
    "vite": "web",
    "node": "web",
    "django": "web",
    "fastapi": "web",
    "flask": "web",
    "python": "generic",
    "dotnet": "generic",
    "godot": "godot",
    "unity": "unity",
    "unreal": "unreal",
    "roblox": "roblox",
    "blender": "blender",
    "rpgmaker": "rpgmaker",
    "web": "web",
    "rust": "generic",
    "go": "generic",
    "generic": "generic",
}


def _run_version(command: str, args: list[str]) -> str:
    path = shutil.which(command)
    if not path:
        return ""
    if os.name == "nt" and path.lower().endswith((".cmd", ".bat")):
        argv = [os.environ.get("COMSPEC") or "cmd.exe", "/c", path, *args]
    else:
        argv = [path, *args]
    try:
        result = subprocess.run(
            argv,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=6,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    text = ((result.stdout or "") + "\n" + (result.stderr or "")).strip()
    return text.splitlines()[0].strip() if text else ""


@lru_cache(maxsize=32)
def _tool_version(tool_id: str) -> str:
    args = {
        "node": ["--version"],
        "npm": ["--version"],
        "pnpm": ["--version"],
        "yarn": ["--version"],
        "bun": ["--version"],
        "python": ["--version"],
        "git": ["--version"],
        "dotnet": ["--version"],
        "godot": ["--version"],
        "rojo": ["--version"],
        "cargo": ["--version"],
        "go": ["version"],
        "blender": ["--version"],
    }.get(tool_id)
    if not args:
        return ""
    return _run_version(tool_id, args)


def _first_existing(paths: list[Path]) -> Path | None:
    for path in paths:
        if path.exists():
            return path
    return None


def _special_tool(tool_id: str) -> tuple[str, str]:
    """Return (path, version) for tools that are not plain PATH commands."""
    if tool_id == "unity":
        hub = _first_existing(
            [
                Path(r"C:\Program Files\Unity Hub\Unity Hub.exe"),
                Path(r"C:\Program Files (x86)\Unity Hub\Unity Hub.exe"),
            ]
        )
        editors = sorted(
            Path(r"C:\Program Files\Unity\Hub\Editor").glob("*"),
            key=lambda item: item.name,
            reverse=True,
        ) if Path(r"C:\Program Files\Unity\Hub\Editor").is_dir() else []
        if editors:
            return str(editors[0]), editors[0].name
        if hub:
            return str(hub), ""
        return "", ""
    if tool_id == "unreal":
        root = Path(r"C:\Program Files\Epic Games")
        if root.is_dir():
            engines = sorted(root.glob("UE_*"), key=lambda item: item.name, reverse=True)
            if engines:
                return str(engines[0]), engines[0].name.replace("UE_", "")
        return "", ""
    if tool_id == "godot":
        candidates = [
            Path(r"C:\Program Files\Godot\Godot.exe"),
            Path(r"C:\Program Files\Godot\godot.exe"),
            Path(r"C:\Program Files (x86)\Godot\Godot.exe"),
        ]
        found = _first_existing(candidates)
        if found:
            return str(found), _run_version(str(found), ["--version"])
        return "", ""
    if tool_id == "blender":
        root = Path(r"C:\Program Files\Blender Foundation")
        if root.is_dir():
            versions = sorted(root.glob("Blender *"), key=lambda item: item.name, reverse=True)
            for version in versions:
                exe = version / "blender.exe"
                if exe.is_file():
                    return str(exe), _run_version(str(exe), ["--version"])
        return "", ""
    return "", ""


def _tool(tool_id: str, required: bool, lang: str = "ru") -> dict[str, Any]:
    path = shutil.which(tool_id) or ""
    version = ""
    if tool_id in {"unity", "unreal", "godot", "blender"}:
        special_path, special_version = _special_tool(tool_id)
        if special_path:
            path = special_path
            version = special_version
    if path and not version:
        version = _tool_version(tool_id)
    return {
        "id": tool_id,
        "name": TOOL_NAMES.get(tool_id, tool_id),
        "required": required,
        "installed": bool(path),
        "path": path,
        "version": version,
        "url": TOOL_URLS.get(tool_id, ""),
        "install_hint": (INSTALL_HINTS_EN if lang == "en" else INSTALL_HINTS).get(tool_id, ""),
        "purpose": (TOOL_PURPOSE_EN if lang == "en" else TOOL_PURPOSE).get(tool_id, ""),
    }


def _package_json(root: Path) -> dict[str, Any]:
    file = root / "package.json"
    if not file.is_file():
        return {}
    try:
        data = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _node_manager(root: Path) -> str:
    if (root / "pnpm-lock.yaml").is_file():
        return "pnpm"
    if (root / "yarn.lock").is_file():
        return "yarn"
    if (root / "bun.lockb").is_file() or (root / "bun.lock").is_file():
        return "bun"
    return "npm"


def _detect_stack(root: Path) -> dict[str, Any] | None:
    files = {item.name for item in root.iterdir()} if root.is_dir() else set()

    if (root / "ProjectSettings" / "ProjectVersion.txt").is_file() or (
        (root / "Assets").is_dir() and (root / "Library").is_dir()
    ):
        version = ""
        version_file = root / "ProjectSettings" / "ProjectVersion.txt"
        if version_file.is_file():
            for line in version_file.read_text(encoding="utf-8", errors="replace").splitlines():
                if line.startswith("m_EditorVersion:"):
                    version = line.split(":", 1)[1].strip()
                    break
        return {
            "id": "unity",
            "label": STACK_LABELS["unity"],
            "engine": "unity",
            "language": "C#",
            "framework": "",
            "version": version,
            "markers": ["ProjectSettings/ProjectVersion.txt"],
            "tools": ["unity"],
            "commands": [{"id": "open", "label": "Открыть в Unity Hub", "command": "Unity Hub → Open project", "kind": "open"}],
        }

    uprojects = sorted(root.glob("*.uproject"))
    if uprojects:
        return {
            "id": "unreal",
            "label": STACK_LABELS["unreal"],
            "engine": "unreal",
            "language": "C++ / Blueprints",
            "framework": "",
            "version": "",
            "markers": [uprojects[0].name],
            "tools": ["unreal"],
            "commands": [{"id": "open", "label": "Открыть .uproject", "command": uprojects[0].name, "kind": "open"}],
        }

    if (root / "project.godot").is_file():
        return {
            "id": "godot",
            "label": STACK_LABELS["godot"],
            "engine": "godot",
            "language": "GDScript / C#",
            "framework": "",
            "version": "",
            "markers": ["project.godot"],
            "tools": ["godot"],
            "commands": [{"id": "open", "label": "Открыть в Godot", "command": "godot --editor project.godot", "kind": "open"}],
        }

    rpg = sorted(root.glob("*.rpgproject"))
    if rpg or (root / "Game.rpgproject").is_file():
        return {
            "id": "rpgmaker",
            "label": STACK_LABELS["rpgmaker"],
            "engine": "rpgmaker",
            "language": "RPG Maker",
            "framework": "",
            "version": "",
            "markers": [rpg[0].name] if rpg else ["Game.rpgproject"],
            "tools": [],
            "commands": [{"id": "open", "label": "Открыть в RPG Maker", "command": "Открой проект в RPG Maker", "kind": "open"}],
        }

    roblox_markers = [
        name for name in files
        if name == "default.project.json" or name.endswith(".project.json") or name.endswith(".rbxlx") or name.endswith(".rbxl")
    ]
    if roblox_markers:
        return {
            "id": "roblox",
            "label": STACK_LABELS["roblox"],
            "engine": "roblox",
            "language": "Luau",
            "framework": "Rojo" if any(name.endswith(".project.json") for name in roblox_markers) else "",
            "version": "",
            "markers": sorted(roblox_markers)[:3],
            "tools": ["rojo"],
            "commands": [{"id": "run", "label": "Запустить Rojo", "command": "rojo serve", "kind": "run"}],
        }

    if any(name.endswith(".blend") for name in files):
        blend = next(name for name in sorted(files) if name.endswith(".blend"))
        return {
            "id": "blender",
            "label": STACK_LABELS["blender"],
            "engine": "blender",
            "language": "Blender",
            "framework": "",
            "version": "",
            "markers": [blend],
            "tools": ["blender"],
            "commands": [{"id": "open", "label": "Открыть .blend", "command": blend, "kind": "open"}],
        }

    package = _package_json(root)
    if package:
        deps = {}
        for key in ("dependencies", "devDependencies", "peerDependencies"):
            value = package.get(key)
            if isinstance(value, dict):
                deps.update(value)
        stack_id = "node"
        for candidate in ("next", "nuxt", "astro", "@sveltejs/kit", "svelte", "vue", "react", "vite"):
            if candidate in deps:
                stack_id = {
                    "next": "next",
                    "nuxt": "nuxt",
                    "astro": "astro",
                    "@sveltejs/kit": "sveltekit",
                    "svelte": "sveltekit",
                    "vue": "vue",
                    "react": "react",
                    "vite": "vite",
                }[candidate]
                break
        manager = _node_manager(root)
        scripts = package.get("scripts") if isinstance(package.get("scripts"), dict) else {}
        commands: list[dict[str, str]] = [
            {"id": "install", "label": "Поставить зависимости", "command": f"{manager} install", "kind": "setup"}
        ]
        for script, label in (("dev", "Запустить dev-сервер"), ("build", "Собрать проект"), ("test", "Запустить тесты")):
            if script in scripts:
                commands.append(
                    {
                        "id": script,
                        "label": label,
                        "command": f"{manager} run {script}",
                        "kind": "run",
                    }
                )
        tools = ["node", manager] if manager in {"pnpm", "yarn", "bun"} else ["node", "npm"]
        return {
            "id": stack_id,
            "label": STACK_LABELS.get(stack_id, STACK_LABELS["node"]),
            "engine": "web",
            "language": "TypeScript / JavaScript",
            "framework": STACK_LABELS.get(stack_id, ""),
            "version": str(package.get("version") or ""),
            "markers": ["package.json"],
            "tools": tools,
            "commands": commands,
            "manager": manager,
        }

    py_markers = [name for name in ("pyproject.toml", "requirements.txt", "Pipfile", "setup.py") if name in files]
    if py_markers:
        stack_id = "python"
        if "manage.py" in files:
            stack_id = "django"
        else:
            blob = ""
            for name in ("pyproject.toml", "requirements.txt"):
                file = root / name
                if file.is_file():
                    try:
                        blob += file.read_text(encoding="utf-8", errors="replace").lower()
                    except OSError:
                        pass
            if "fastapi" in blob:
                stack_id = "fastapi"
            elif "flask" in blob:
                stack_id = "flask"
        commands = [
            {"id": "venv", "label": "Создать виртуальное окружение", "command": "python -m venv .venv", "kind": "setup"},
            {"id": "activate", "label": "Активировать окружение", "command": r".venv\Scripts\activate", "kind": "setup"},
        ]
        if "requirements.txt" in py_markers:
            commands.append({"id": "install", "label": "Поставить зависимости", "command": "pip install -r requirements.txt", "kind": "setup"})
        else:
            commands.append({"id": "install", "label": "Поставить зависимости", "command": "pip install -e .", "kind": "setup"})
        return {
            "id": stack_id,
            "label": STACK_LABELS.get(stack_id, STACK_LABELS["python"]),
            "engine": STACK_ENGINES.get(stack_id, "generic"),
            "language": "Python",
            "framework": STACK_LABELS.get(stack_id, "") if stack_id != "python" else "",
            "version": "",
            "markers": py_markers,
            "tools": ["python"],
            "commands": commands,
        }

    csproj = sorted(root.glob("*.csproj"))
    sln = sorted(root.glob("*.sln"))
    if csproj or sln:
        return {
            "id": "dotnet",
            "label": STACK_LABELS["dotnet"],
            "engine": "generic",
            "language": "C#",
            "framework": "",
            "version": "",
            "markers": [item.name for item in (sln or csproj)][:2],
            "tools": ["dotnet"],
            "commands": [
                {"id": "restore", "label": "Восстановить пакеты", "command": "dotnet restore", "kind": "setup"},
                {"id": "build", "label": "Собрать проект", "command": "dotnet build", "kind": "run"},
            ],
        }

    if (root / "Cargo.toml").is_file():
        return {
            "id": "rust",
            "label": STACK_LABELS["rust"],
            "engine": "generic",
            "language": "Rust",
            "framework": "",
            "version": "",
            "markers": ["Cargo.toml"],
            "tools": ["cargo"],
            "commands": [
                {"id": "build", "label": "Собрать проект", "command": "cargo build", "kind": "run"},
                {"id": "test", "label": "Запустить тесты", "command": "cargo test", "kind": "run"},
            ],
        }

    if (root / "go.mod").is_file():
        return {
            "id": "go",
            "label": STACK_LABELS["go"],
            "engine": "generic",
            "language": "Go",
            "framework": "",
            "version": "",
            "markers": ["go.mod"],
            "tools": ["go"],
            "commands": [
                {"id": "install", "label": "Скачать модули", "command": "go mod download", "kind": "setup"},
                {"id": "build", "label": "Собрать проект", "command": "go build ./...", "kind": "run"},
            ],
        }

    web_markers = [
        name
        for name in ("index.html", "vite.config.ts", "vite.config.js", "next.config.js", "next.config.mjs")
        if (root / name).is_file()
    ]
    if web_markers:
        return {
            "id": "web",
            "label": STACK_LABELS["web"],
            "engine": "web",
            "language": "HTML / CSS / JavaScript",
            "framework": "",
            "version": "",
            "markers": web_markers[:3],
            "tools": [],
            "commands": [],
        }

    return None


def _dependencies(root: Path, stack: dict[str, Any] | None, lang: str = "ru") -> dict[str, Any]:
    if stack is None:
        return {
            "installed": None,
            "marker": "",
            "hint": "Empty folder — the project has no dependencies." if lang == "en" else "Пустая папка — зависимостей проекта нет.",
        }
    stack_id = stack["id"]
    if stack_id in {"next", "nuxt", "astro", "sveltekit", "vue", "react", "vite", "node"}:
        manager = stack.get("manager") or _node_manager(root)
        lock = {
            "pnpm": "pnpm-lock.yaml",
            "yarn": "yarn.lock",
            "bun": "bun.lockb",
            "npm": "package-lock.json",
        }.get(manager, "package-lock.json")
        return {
            "installed": (root / "node_modules").is_dir(),
            "marker": "node_modules",
            "lockfile": lock if (root / lock).is_file() else "",
            "hint": "" if (root / "node_modules").is_dir() else (f"Run “{manager} install”." if lang == "en" else f"Выполни «{manager} install»."),
        }
    if stack_id in {"django", "fastapi", "flask", "python"}:
        venv = _first_existing([root / ".venv", root / "venv", root / "env"])
        return {
            "installed": bool(venv),
            "marker": venv.name if venv else "",
            "hint": "" if venv else ("Create .venv and install dependencies." if lang == "en" else "Создай .venv и поставь зависимости."),
        }
    if stack_id == "dotnet":
        assets = list(root.glob("obj/project.assets.json"))
        return {
            "installed": bool(assets),
            "marker": "obj/project.assets.json" if assets else "",
            "hint": "" if assets else ("Run “dotnet restore”." if lang == "en" else "Выполни «dotnet restore»."),
        }
    if stack_id == "godot":
        return {
            "installed": (root / ".godot").is_dir(),
            "marker": ".godot" if (root / ".godot").is_dir() else "",
            "hint": "" if (root / ".godot").is_dir() else ("Open the project in Godot once to import it." if lang == "en" else "Открой проект в Godot один раз для импорта."),
        }
    if stack_id == "unity":
        return {
            "installed": (root / "Library").is_dir(),
            "marker": "Library" if (root / "Library").is_dir() else "",
            "hint": "" if (root / "Library").is_dir() else ("Open the project in Unity Hub." if lang == "en" else "Открой проект в Unity Hub."),
        }
    if stack_id == "unreal":
        return {
            "installed": (root / "Binaries").is_dir() or (root / "Intermediate").is_dir(),
            "marker": "Binaries/Intermediate",
            "hint": "" if (root / "Binaries").is_dir() else ("Build the project in Unreal Editor." if lang == "en" else "Собери проект в Unreal Editor."),
        }
    if stack_id == "roblox":
        return {
            "installed": (root / "Packages").is_dir() or (root / "sourcemap.json").is_file(),
            "marker": "Packages/sourcemap.json",
            "hint": "" if (root / "Packages").is_dir() else ("Start Rojo and sync the project." if lang == "en" else "Запусти Rojo и синхронизируй проект."),
        }
    return {"installed": None, "marker": "", "hint": ""}


def detect_project(root: Path, lang: str = "ru") -> dict[str, Any]:
    """Return a complete, UI-friendly readiness snapshot for a project folder."""
    lang = "en" if str(lang).lower().startswith("en") else "ru"
    root = root.expanduser().resolve()
    stack = _detect_stack(root)
    if stack is None:
        stack = {
            "id": "generic",
            "label": STACK_LABELS["generic"],
            "engine": "generic",
            "language": "",
            "framework": "",
            "version": "",
            "markers": [],
            "tools": [],
            "commands": [],
        }
    if lang == "en":
        if stack["id"] == "generic":
            stack["label"] = "No engine"
        stack["commands"] = [
            {**item, "label": COMMAND_LABELS_EN.get(str(item.get("label") or ""), str(item.get("label") or ""))}
            for item in stack.get("commands") or []
        ]

    required = list(dict.fromkeys(stack.get("tools") or []))
    tools = [_tool(tool_id, True, lang) for tool_id in required]
    recommended = ["git"]
    for tool_id in recommended:
        if tool_id not in required:
            tools.append(_tool(tool_id, False, lang))

    missing = [item for item in tools if item["required"] and not item["installed"]]
    deps = _dependencies(root, stack, lang)
    warnings: list[str] = []
    if stack["id"] == "generic" and not stack["markers"]:
        warnings.append(
            "There are no project files yet — this is normal for a new empty folder."
            if lang == "en"
            else "В папке нет файлов проекта — это нормально для новой пустой папки."
        )
    if missing:
        prefix = "Missing tools: " if lang == "en" else "Не хватает инструментов: "
        warnings.append(prefix + ", ".join(item["name"] for item in missing))
    if deps.get("installed") is False:
        warnings.append(
            "Project dependencies are not installed yet."
            if lang == "en"
            else "Зависимости проекта ещё не установлены."
        )
    if not (root / ".git").is_dir():
        warnings.append(
            "Git is not initialized — history and worktree rollbacks are unavailable."
            if lang == "en"
            else "Git не инициализирован — история и откаты через worktree недоступны."
        )

    blocked = bool(missing)
    needs_setup = deps.get("installed") is False
    status = "blocked" if blocked else "setup" if needs_setup else "ready"
    if lang == "en":
        summary = {
            "blocked": "The project cannot run yet: install the missing tools first.",
            "setup": "Tools are ready; install the project dependencies.",
            "ready": "The project is ready to work.",
        }[status]
        if stack["id"] == "generic" and not stack["markers"]:
            summary = "Empty folder — start from scratch."
        kova_note = (
            "Kova works right after installation — it does not need Node.js, "
            "Python or the project dependencies."
        )
        docs = [
            {"title": "Kova installation", "url": "https://github.com/AlexeyKurgan/Kova#readme"},
            {"title": "Project documentation", "url": "https://github.com/AlexeyKurgan/Kova/tree/main/docs"},
        ]
    else:
        summary = {
            "blocked": "Проект не запустится: сначала поставь инструменты.",
            "setup": "Инструменты есть, осталось поставить зависимости.",
            "ready": "Проект готов к работе.",
        }[status]
        if stack["id"] == "generic" and not stack["markers"]:
            summary = "Пустая папка — можно начинать с нуля."
        kova_note = (
            "Kova работает сразу после установки — ей не нужны Node.js, Python "
            "или зависимости проекта."
        )
        docs = [
            {"title": "Установка Kova", "url": "https://github.com/AlexeyKurgan/Kova#readme"},
            {"title": "Документация проекта", "url": "https://github.com/AlexeyKurgan/Kova/tree/main/docs"},
        ]

    return {
        "path": str(root),
        "name": root.name,
        "stack": stack,
        "tools": tools,
        "missing_tools": [item["id"] for item in missing],
        "dependencies": deps,
        "commands": stack.get("commands") or [],
        "warnings": warnings,
        "status": status,
        "summary": summary,
        "kova_ready": True,
        "kova_note": kova_note,
        "docs": docs,
    }


def provider_setup_hint(provider: dict[str, Any]) -> dict[str, str]:
    """Small helper for provider cards: install/auth docs without running anything."""
    provider_id = str(provider.get("id") or "")
    return {
        "install": {
            "opencode": "npm i -g opencode-ai",
            "codex": "npm i -g @openai/codex",
            "claude": "npm i -g @anthropic-ai/claude-code",
            "gemini": "npm i -g @google/gemini-cli",
            "aider": "python -m pip install aider-chat",
            "goose": "см. документацию Goose",
            "qwen": "npm i -g @qwen-code/qwen-code",
        }.get(provider_id, ""),
        "auth": AUTH_HINTS.get(provider_id, ""),
        "docs": str(provider.get("url") or ""),
    }
