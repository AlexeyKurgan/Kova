"""Project handoff: where we stopped and what to do next.

This is the factual counterpart to a chat summary. It reads tasks, runs,
decisions and the project profile, then returns a compact resume digest that can
be shown in the UI or injected into a new session.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import decisions, pack_library, project_profile
from .domain.enums import TaskStatus
from .storage.projects import load_project
from .storage.tasks import list_tasks

ACTIVE = {TaskStatus.draft, TaskStatus.ready, TaskStatus.working, TaskStatus.review}
LAST_VISIT_FILE = "last_visit.json"


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="microseconds")


def _last_seen(hub: Path) -> str:
    path = hub / "memory" / LAST_VISIT_FILE
    if not path.is_file():
        return ""
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    return str((payload or {}).get("last_seen_at") or "")


def mark_seen(hub: Path) -> dict[str, Any]:
    path = hub / "memory" / LAST_VISIT_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    stamp = _now()
    path.write_text(
        json.dumps({"last_seen_at": stamp}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return {"last_seen_at": stamp}


def _after(value: str, since: str) -> bool:
    if not value or not since:
        return False
    try:
        return datetime.fromisoformat(value) > datetime.fromisoformat(since)
    except ValueError:
        return False


def build_handoff(hub: Path, task_limit: int = 6, run_limit: int = 6) -> dict[str, Any]:
    from .agents.runner import list_runs

    project = load_project(hub)
    tasks = [task for task in list_tasks(hub) if task.status in ACTIVE]
    tasks.sort(key=lambda task: task.updated_at, reverse=True)
    runs = list_runs(hub, limit=run_limit)
    decisions_rows = decisions.list_decisions(hub, limit=5)
    profile = project_profile.load_profile(hub)
    packs = pack_library.enabled_packs(hub)

    failed = [
        run
        for run in runs
        if str(run.get("status") or "") in {"failed", "interrupted", "cancelled"}
    ]
    last_seen = _last_seen(hub)
    changed_tasks = (
        [
            task
            for task in list_tasks(hub)
            if last_seen and task.updated_at > datetime.fromisoformat(last_seen)
        ]
        if last_seen
        else []
    )
    changed_runs = (
        [
            run
            for run in runs
            if last_seen and _after(str(run.get("finished_at") or ""), last_seen)
        ]
        if last_seen
        else []
    )
    changed_decisions = (
        [
            row
            for row in decisions_rows
            if last_seen and _after(str(row.get("date") or ""), last_seen)
        ]
        if last_seen
        else []
    )
    open_rows = [
        {
            "id": task.id,
            "title": task.title,
            "status": task.status.value,
            "module": task.module,
            "next_step": task.next_step,
            "criteria": {
                "done": len([item for item in task.criteria if item.done]),
                "total": len(task.criteria),
            },
        }
        for task in tasks[:task_limit]
    ]
    review_tasks = [
        {"id": task.id, "title": task.title}
        for task in tasks
        if task.status == TaskStatus.review
    ]
    open_questions = [
        task.next_step
        for task in tasks
        if task.next_step and "?" in task.next_step
    ][:5]
    next_steps: list[str] = []
    for task in tasks:
        if task.next_step and task.next_step not in next_steps:
            next_steps.append(task.next_step)
    for task in tasks:
        if len(next_steps) >= 3:
            break
        if task.title not in next_steps:
            next_steps.append(task.title)
    recent_done = []
    for task in list_tasks(hub):
        if task.status in {TaskStatus.done, TaskStatus.archived}:
            recent_done.append(
                {"id": task.id, "title": task.title, "updated_at": task.updated_at.isoformat()}
            )
    recent_done.sort(key=lambda item: item["updated_at"], reverse=True)

    blocks: list[str] = []
    if project.name:
        blocks.append(f"# Project: {project.name}")
    if profile.get("summary"):
        blocks.append(f"Summary: {profile['summary']}")
    if profile.get("stack"):
        blocks.append(
            "Stack: " + ", ".join(f"{key}={value}" for key, value in profile["stack"].items())
        )
    if packs:
        blocks.append("Packs: " + ", ".join(row["name"] for row in packs))
    if last_seen:
        since = (
            f"Since last visit ({last_seen}): "
            f"{len(changed_tasks)} tasks, {len(changed_runs)} runs, "
            f"{len(changed_decisions)} decisions changed."
        )
        blocks.append("\n## " + since)
    if open_rows:
        blocks.append("\n## Open tasks")
        for row in open_rows:
            blocks.append(
                f"- [{row['status']}] {row['title']} (criteria {row['criteria']['done']}/{row['criteria']['total']})"
                + (f" — next: {row['next_step']}" if row["next_step"] else "")
            )
    if review_tasks:
        blocks.append("\n## Waiting for review")
        blocks += [f"- {row['title']}" for row in review_tasks]
    if failed:
        blocks.append("\n## Recent failures")
        for run in failed[:4]:
            blocks.append(
                f"- {run.get('task_title') or run.get('task_id')}: {run.get('error') or run.get('status')}"
            )
    if decisions_rows:
        blocks.append("\n## Recent decisions")
        for row in decisions_rows:
            blocks.append(f"- {row['date']} — {row['title']}")
    if open_questions:
        blocks.append("\n## Open questions")
        blocks += [f"- {question}" for question in open_questions]
    if next_steps:
        blocks.append("\n## Next three steps")
        blocks += [f"{index + 1}. {step}" for index, step in enumerate(next_steps[:3])]
    text = "\n".join(blocks).strip()
    return {
        "generated_at": _now(),
        "project": {
            "name": project.name,
            "engine": project.engine.value,
            "kind": profile.get("kind") or "other",
            "summary": profile.get("summary") or "",
            "stack": profile.get("stack") or {},
            "packs": [row["id"] for row in packs],
        },
        "counts": {
            "open_tasks": len(tasks),
            "review_tasks": len(review_tasks),
            "failed_runs": len(failed),
            "done_tasks": len(recent_done),
            "decisions": len(decisions_rows),
        },
        "open_tasks": open_rows,
        "review_tasks": review_tasks,
        "recent_done": recent_done[:run_limit],
        "recent_runs": [
            {
                "id": run.get("id"),
                "task_id": run.get("task_id"),
                "task_title": run.get("task_title"),
                "status": run.get("status"),
                "provider_name": run.get("provider_name"),
                "finished_at": run.get("finished_at"),
            }
            for run in runs
        ],
        "failures": [
            {
                "id": run.get("id"),
                "task_title": run.get("task_title"),
                "error": run.get("error"),
                "status": run.get("status"),
            }
            for run in failed[:run_limit]
        ],
        "decisions": decisions_rows,
        "open_questions": open_questions,
        "next_steps": next_steps[:3],
        "since_last_visit": {
            "last_seen_at": last_seen,
            "tasks_changed": len(changed_tasks),
            "runs_finished": len(changed_runs),
            "decisions_added": len(changed_decisions),
            "task_titles": [task.title for task in changed_tasks[:10]],
            "run_titles": [run.get("task_title") for run in changed_runs[:10]],
        },
        "text": text,
    }


def context_text(hub: Path, max_chars: int = 3000) -> str:
    report = build_handoff(hub)
    if not report["text"]:
        return ""
    return ("## Где мы остановились\n" + report["text"])[:max_chars]
