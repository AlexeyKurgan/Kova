"""Persistent project memory: brief, module cards, task summaries and recap.

The file lives inside the project (`.hub/memory/project.json`) so it travels
with the project. It is deterministic: no model calls are made here.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

MEMORY_VERSION = 1
MODULE_BY_TYPE = {
    "model": "Модели",
    "animation": "Анимации",
    "effect": "Эффекты",
    "texture": "Текстуры",
    "code": "Код",
    "level": "Уровни",
    "export": "Экспорт",
    "design": "Дизайн",
    "document": "Документация",
}

MODULE_LABELS = {
    "en": {
        "Модели": "Models",
        "Анимации": "Animations",
        "Эффекты": "Effects",
        "Текстуры": "Textures",
        "Код": "Code",
        "Уровни": "Levels",
        "Экспорт": "Export",
        "Дизайн": "Design",
        "Документация": "Documentation",
        "Без направления": "No direction",
    },
    "uk": {
        "Модели": "Моделі",
        "Анимации": "Анімації",
        "Эффекты": "Ефекти",
        "Текстуры": "Текстури",
        "Код": "Код",
        "Уровни": "Рівні",
        "Экспорт": "Експорт",
        "Дизайн": "Дизайн",
        "Документация": "Документація",
        "Без направления": "Без напряму",
    },
}


def _module_label(value: Any, lang: str = "ru") -> str:
    text = str(value or "")
    return MODULE_LABELS.get(lang, {}).get(text, text)


def _now() -> datetime:
    return datetime.now(timezone.utc).astimezone()


def _stamp(value: datetime | None = None) -> str:
    return (value or _now()).isoformat(timespec="seconds")


def _parse(value: Any) -> datetime | None:
    text = str(value or "").strip()
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def _short(value: Any, limit: int = 240) -> str:
    text = " ".join(str(value or "").split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _memory_file(hub: Path) -> Path:
    return hub / "memory" / "project.json"


def module_name(task: Any) -> str:
    explicit = str(getattr(task, "module", "") or "").strip()
    if explicit:
        return explicit
    kind = getattr(getattr(task, "type", None), "value", "")
    return MODULE_BY_TYPE.get(str(kind), "Без направления")


def _task_summary(task: Any) -> dict[str, Any]:
    goal = _short(getattr(task, "goal", "") or getattr(task, "title", ""))
    criteria = getattr(task, "criteria", []) or []
    done = sum(1 for item in criteria if getattr(item, "done", False))
    total = len(criteria)
    return {
        "id": str(getattr(task, "id", "")),
        "title": str(getattr(task, "title", "")),
        "status": str(getattr(getattr(task, "status", None), "value", "")),
        "module": module_name(task),
        "agent": str(getattr(task, "assigned_agent", "") or ""),
        "summary": goal,
        "criteria": f"{done}/{total}" if total else "",
        "files": [],
        "at": _stamp(getattr(task, "updated_at", None) if isinstance(getattr(task, "updated_at", None), datetime) else None),
        "parent_task_id": str(getattr(task, "parent_task_id", "") or ""),
        "source_artifact_path": str(getattr(task, "source_artifact_path", "") or ""),
        "run_id": "",
        "error": "",
    }


def _project_name(hub: Path) -> str:
    try:
        data = json.loads((hub / "project.json").read_text(encoding="utf-8"))
        return str(data.get("name") or hub.parent.name)
    except (OSError, ValueError):
        return hub.parent.name


def _empty() -> dict[str, Any]:
    return {
        "version": MEMORY_VERSION,
        "updated_at": "",
        "brief": "",
        "modules": {},
        "tasks": {},
    }


def load_memory(hub: Path) -> dict[str, Any]:
    path = _memory_file(hub)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = _empty()
    if not isinstance(data, dict):
        data = _empty()
    data.setdefault("modules", {})
    data.setdefault("tasks", {})
    data["version"] = MEMORY_VERSION
    return data


def _write_memory(hub: Path, data: dict[str, Any]) -> dict[str, Any]:
    path = _memory_file(hub)
    path.parent.mkdir(parents=True, exist_ok=True)
    data["updated_at"] = _stamp()
    data["version"] = MEMORY_VERSION
    tmp = path.with_suffix(".tmp")
    tmp.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    tmp.replace(path)
    return data


def _brief(
    hub: Path,
    tasks: list[Any],
    summaries: dict[str, dict[str, Any]],
    modules: dict[str, Any],
    lang: str = "ru",
) -> str:
    code = str(lang).lower()[:2]
    if code not in {"en", "uk"}:
        code = "ru"

    def pick(en: str, uk: str, ru: str) -> str:
        return en if code == "en" else uk if code == "uk" else ru

    name = _project_name(hub)
    total = len(tasks)
    done = sum(1 for task in tasks if str(getattr(getattr(task, "status", None), "value", "")) == "done")
    active = sum(
        1
        for task in tasks
        if str(getattr(getattr(task, "status", None), "value", "")) in {"working", "checking"}
    )
    review = sum(1 for task in tasks if str(getattr(getattr(task, "status", None), "value", "")) == "review")
    recent = sorted(
        summaries.values(),
        key=lambda row: str(row.get("at") or ""),
        reverse=True,
    )[:8]
    lines = [
        f"# {pick('Project Brief', 'Бриф проєкту', 'Бриф проекта')} — {name}",
        "",
        f"{pick('Updated', 'Оновлено', 'Обновлено')}: {_stamp()}",
        "",
        f"## {pick('State', 'Стан', 'Состояние')}",
        pick(
            f"- Tasks: {total}; done: {done}; in progress: {active}; Review: {review}.",
            f"- Завдань: {total}; виконано: {done}; у роботі: {active}; Review: {review}.",
            f"- Задач: {total}; готово: {done}; в работе: {active}; Review: {review}.",
        ),
    ]
    if recent:
        last = recent[0]
        lines.append(
            f"- {pick('Last task', 'Останнє завдання', 'Последняя задача')}: "
            f"«{last.get('title')}» — {last.get('status')} "
            f"({_module_label(last.get('module'), lang)})."
        )
    lines.extend(["", f"## {pick('Modules', 'Модулі', 'Модули')}"])
    if modules:
        for module, card in sorted(modules.items()):
            rows = card.get("tasks") or []
            finished = sum(1 for row in rows if row.get("status") == "done")
            latest = _short((rows[-1] if rows else {}).get("title", "—"), 80)
            lines.append(
                pick(
                    f"- {_module_label(module, lang)}: {len(rows)} tasks, "
                    f"{finished} done; latest: {latest}.",
                    f"- {_module_label(module, lang)}: {len(rows)} завдань, "
                    f"виконано {finished}; останнє: {latest}.",
                    f"- {_module_label(module, lang)}: {len(rows)} задач, "
                    f"готово {finished}; последняя: {latest}.",
                )
            )
    else:
        lines.append(
            pick(
                "- No modules yet.",
                "- Поки немає прив'язаних модулів.",
                "- Пока нет привязанных модулей.",
            )
        )
    lines.extend(["", f"## {pick('Recent tasks', 'Останні завдання', 'Последние задачи')}"])
    if recent:
        for row in recent:
            lines.append(
                f"- [{row.get('status', '?')}] {row.get('title')} · {row.get('module')}"
                f"{' · ' + row.get('agent') if row.get('agent') else ''}: {_short(row.get('summary'), 180)}"
            )
    else:
        lines.append(
            pick(
                "- No completed tasks yet.",
                "- Поки немає завершених завдань.",
                "- Пока нет завершённых задач.",
            )
        )
    files = []
    for row in recent:
        for path in row.get("files") or []:
            if path not in files:
                files.append(path)
    if files:
        lines.extend(["", f"## {pick('Recent files', 'Останні файли', 'Последние файлы')}"])
        for path in files[:15]:
            lines.append(f"- `{path}`")
    return chr(10).join(lines) + chr(10)


def _latest_runs(hub: Path) -> dict[str, dict[str, Any]]:
    rows: dict[str, dict[str, Any]] = {}
    directory = hub / "agents" / "runs"
    if not directory.is_dir():
        return rows
    for path in directory.glob("run_*.json"):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(payload, dict):
            continue
        task_id = str(payload.get("task_id") or "")
        if not task_id:
            continue
        current = rows.get(task_id)
        if current is None or str(payload.get("started_at") or "") > str(current.get("started_at") or ""):
            rows[task_id] = payload
    return rows


def sync_memory(
    hub: Path,
    tasks: list[Any] | None = None,
    lang: str = "ru",
) -> dict[str, Any]:
    if tasks is None:
        from .storage.tasks import list_tasks

        tasks = list_tasks(hub)
    data = load_memory(hub)
    latest_runs = _latest_runs(hub)
    summaries: dict[str, dict[str, Any]] = {}
    for task in tasks:
        task_id = str(getattr(task, "id", ""))
        if not task_id:
            continue
        current = data["tasks"].get(task_id)
        if not isinstance(current, dict):
            current = _task_summary(task)
        current["title"] = str(getattr(task, "title", current.get("title", "")))
        current["status"] = str(getattr(getattr(task, "status", None), "value", current.get("status", "")))
        current["module"] = module_name(task)
        current["agent"] = str(getattr(task, "assigned_agent", "") or current.get("agent") or "")
        current["parent_task_id"] = str(getattr(task, "parent_task_id", "") or "")
        current["source_artifact_path"] = str(getattr(task, "source_artifact_path", "") or "")
        latest = latest_runs.get(task_id)
        if latest is not None:
            files = [
                str(item.get("path") or "")
                for item in (latest.get("changes") or [])
                if isinstance(item, dict) and str(item.get("path") or "").strip()
            ]
            if files and not current.get("files"):
                current["files"] = list(dict.fromkeys(files))
            if not current.get("agent"):
                current["agent"] = str(latest.get("provider_name") or "")
            if not current.get("run_id"):
                current["run_id"] = str(latest.get("id") or "")
            if not current.get("at") and latest.get("finished_at"):
                current["at"] = str(latest.get("finished_at"))
        summaries[task_id] = current
    data["tasks"] = summaries

    modules: dict[str, Any] = {}
    for task_id, row in summaries.items():
        module = str(row.get("module") or "Без направления")
        card = modules.setdefault(
            module,
            {"name": module, "updated_at": "", "tasks": [], "files": [], "agents": []},
        )
        card["tasks"].append(
            {
                "id": task_id,
                "title": row.get("title", ""),
                "status": row.get("status", ""),
                "summary": row.get("summary", ""),
                "at": row.get("at", ""),
            }
        )
        for path in row.get("files") or []:
            if path not in card["files"]:
                card["files"].append(path)
        agent = str(row.get("agent") or "")
        if agent and agent not in card["agents"]:
            card["agents"].append(agent)
        if str(row.get("at") or "") > str(card.get("updated_at") or ""):
            card["updated_at"] = str(row.get("at") or "")
    for card in modules.values():
        card["tasks"].sort(key=lambda item: str(item.get("at") or ""))
    data["modules"] = modules
    data["brief"] = _brief(hub, tasks, summaries, modules, lang)
    return _write_memory(hub, data)


def update_from_run(hub: Path, task: Any, run: dict[str, Any]) -> dict[str, Any]:
    data = sync_memory(hub)
    task_id = str(getattr(task, "id", ""))
    if not task_id:
        return data
    current = data["tasks"].get(task_id) or _task_summary(task)
    changes = run.get("changes") or []
    files = [str(item.get("path") or "") for item in changes if isinstance(item, dict)]
    files = [path for path in dict.fromkeys(files) if path]
    error = str(run.get("error") or "").strip()
    status = str(run.get("status") or getattr(getattr(task, "status", None), "value", ""))
    goal = _short(getattr(task, "goal", "") or getattr(task, "title", ""), 260)
    if error:
        summary = f"Ошибка запуска: {_short(error, 220)}"
    else:
        summary = goal
        if files:
            summary = f"{summary} Изменено файлов: {len(files)}."
    current.update(
        {
            "title": str(getattr(task, "title", current.get("title", ""))),
            "status": str(getattr(getattr(task, "status", None), "value", status)),
            "module": module_name(task),
            "agent": str(getattr(task, "assigned_agent", "") or current.get("agent") or ""),
            "summary": summary,
            "files": files or current.get("files") or [],
            "at": str(run.get("finished_at") or _stamp()),
            "run_id": str(run.get("id") or ""),
            "error": error,
        }
    )
    data["tasks"][task_id] = current
    _write_memory(hub, data)
    data = sync_memory(hub)
    return data


def recap(hub: Path, days: int = 30) -> str:
    data = sync_memory(hub)
    cutoff = _now() - timedelta(days=max(1, days))
    rows = [
        row
        for row in data["tasks"].values()
        if (_parse(row.get("at")) or cutoff) >= cutoff
    ]
    rows.sort(key=lambda row: str(row.get("at") or ""), reverse=True)
    open_rows = [
        row
        for row in data["tasks"].values()
        if str(row.get("status") or "") not in {"done", "archived"}
    ]
    open_rows.sort(key=lambda row: str(row.get("at") or ""), reverse=True)
    lines = [f"# Recap — {_project_name(hub)}", "", f"Период: последние {days} дней.", ""]
    lines.append("## Что делали")
    if rows:
        for row in rows[:20]:
            stamp = str(row.get("at") or "")[:16].replace("T", " ")
            files = len(row.get("files") or [])
            lines.append(
                f"- {stamp} · «{row.get('title')}» · {row.get('module')} · {row.get('status')}"
                f"{f' · файлов: {files}' if files else ''}"
            )
            if row.get("summary"):
                lines.append(f"  {_short(row.get('summary'), 220)}")
    else:
        lines.append("- За этот период завершённых задач нет.")
    lines.extend(["", "## Ещё открыто"])
    if open_rows:
        for row in open_rows[:15]:
            lines.append(f"- «{row.get('title')}» · {row.get('module')} · {row.get('status')}")
    else:
        lines.append("- Открытых задач нет.")
    lines.extend(["", "## Последние файлы"])
    files = []
    for row in rows:
        for path in row.get("files") or []:
            if path not in files:
                files.append(path)
    if files:
        for path in files[:20]:
            lines.append(f"- `{path}`")
    else:
        lines.append("- Нет изменённых файлов за период.")
    return "\n".join(lines) + "\n"


def context_text(hub: Path, task: Any, max_chars: int = 3800) -> str:
    data = sync_memory(hub)
    module = module_name(task)
    card = data["modules"].get(module) or {}
    task_row = data["tasks"].get(str(getattr(task, "id", ""))) or {}
    lines = ["## Память проекта", ""]
    brief = str(data.get("brief") or "").strip()
    if brief:
        lines.append(brief)
    if card:
        lines.extend(
            [
                "",
                f"## Модуль: {module}",
                f"- Задач: {len(card.get('tasks') or [])}",
            ]
        )
        agents = card.get("agents") or []
        if agents:
            lines.append(f"- Агенты: {', '.join(agents[:4])}")
        recent = list(card.get("tasks") or [])[-4:]
        if recent:
            lines.append("- Последние задачи:")
            for row in recent:
                lines.append(
                    f"  - «{row.get('title')}» ({row.get('status')}): {_short(row.get('summary'), 160)}"
                )
        files = card.get("files") or []
        if files:
            lines.append("- Файлы модуля:")
            for path in files[:15]:
                lines.append(f"  - `{path}`")
    if task_row.get("source_artifact_path"):
        lines.extend(["", f"Источник задачи: `{task_row.get('source_artifact_path')}`"])
    text = "\n".join(lines)
    if len(text) > max_chars:
        text = text[: max_chars - 1] + "…"
    return text


def impact(hub: Path, task_id: str) -> list[dict[str, Any]]:
    data = sync_memory(hub)
    tasks = data["tasks"]
    source = tasks.get(task_id)
    if not source:
        return []
    module = str(source.get("module") or "")
    children: dict[str, list[str]] = {}
    for row_id, row in tasks.items():
        parent = str(row.get("parent_task_id") or "")
        if parent:
            children.setdefault(parent, []).append(row_id)
    result: list[dict[str, Any]] = []
    seen: set[str] = set()
    queue = [task_id]
    while queue:
        current = queue.pop(0)
        for child in children.get(current, []):
            if child in seen or child == task_id:
                continue
            seen.add(child)
            queue.append(child)
            row = tasks[child]
            result.append(
                {
                    "id": child,
                    "title": row.get("title", ""),
                    "status": row.get("status", ""),
                    "module": row.get("module", ""),
                    "reason": "дочерняя задача",
                }
            )
    for row_id, row in tasks.items():
        if row_id == task_id or row_id in seen:
            continue
        if module and row.get("module") == module:
            result.append(
                {
                    "id": row_id,
                    "title": row.get("title", ""),
                    "status": row.get("status", ""),
                    "module": row.get("module", ""),
                    "reason": "тот же модуль",
                }
            )
    return result[:40]


def snapshot(hub: Path, lang: str = "ru") -> dict[str, Any]:
    return sync_memory(hub, lang=lang)
