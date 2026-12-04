import json
import re
import subprocess
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Any

from ..domain.autopilot import AutopilotConfig, AutopilotEntry, AutopilotRun
from ..domain.common import utc_now
from ..domain.enums import Engine, ReviewStatus, TaskStatus, TaskType
from ..domain.ledger import LedgerEvent
from ..domain.task import Criterion, Task
from ..security.paths import resolve_inside
from ..security.secrets import get_secret
from ..storage.ledger import append_event
from ..storage.autopilot import load_autopilot, save_autopilot
from ..storage.projects import load_project, read_active_hub
from ..storage.tasks import get_task, list_tasks, save_task
from . import runner
from .chat_safety import harden_chat_args, prepare_chat_env
from .cli_output import parse_output
from .providers import build_command, get_provider, provider_env

_STATE_LOCK = threading.Lock()
_STOP = threading.Event()
_THREAD: threading.Thread | None = None
_ACTIVE_RUN = {"run_id": ""}
_TERMINAL = {"succeeded", "failed", "cancelled", "interrupted"}
MAX_REVIEW_CHARS = 160_000


def autopilot_running() -> bool:
    return _THREAD is not None and _THREAD.is_alive()


def _model_for(provider_id: str, explicit: str = "", fallback: str = "") -> str:
    provider = get_provider(provider_id) or {}
    return str(
        explicit
        or fallback
        or provider.get("default_model")
        or provider.get("api_model")
        or ""
    )


def reviewer_is_independent(config: AutopilotConfig) -> bool:
    if (
        not config.implementer_provider
        or not config.reviewer_provider
        or config.implementer_provider != config.reviewer_provider
    ):
        return True
    return _model_for(
        config.implementer_provider, config.implementer_model
    ) != _model_for(config.reviewer_provider, config.reviewer_model)


def stop_autopilot() -> None:
    _STOP.set()
    run_id = _ACTIVE_RUN.get("run_id") or ""
    hub = read_active_hub()
    if run_id and hub is not None:
        try:
            runner.cancel_run(hub, run_id)
        except (OSError, RuntimeError):
            pass


def module_tasks(hub: Path, module: str) -> list:
    rows = [
        task
        for task in list_tasks(hub)
        if task.module.strip() == module and task.status not in {TaskStatus.done, TaskStatus.archived}
    ]
    by_id = {task.id: task for task in rows}
    order: list = []
    visiting: set[str] = set()
    visited: set[str] = set()

    def visit(task) -> None:
        if task.id in visited:
            return
        if task.id in visiting:
            raise ValueError(f"cycle in module dependencies: {task.title}")
        visiting.add(task.id)
        for dependency in task.depends_on:
            if dependency in by_id:
                visit(by_id[dependency])
        visiting.discard(task.id)
        visited.add(task.id)
        order.append(task)

    for task in rows:
        visit(task)
    return order


def list_modules(hub: Path) -> list[dict[str, Any]]:
    groups: dict[str, dict[str, Any]] = {}
    for task in list_tasks(hub):
        module = task.module.strip()
        if not module:
            continue
        row = groups.setdefault(
            module,
            {"module": module, "open": 0, "done": 0, "total": 0},
        )
        row["total"] += 1
        if task.status in {TaskStatus.done, TaskStatus.archived}:
            row["done"] += 1
        else:
            row["open"] += 1
    return sorted(groups.values(), key=lambda item: item["module"].lower())


def module_graph(hub: Path, module: str) -> dict[str, Any] | None:
    rows = [task for task in list_tasks(hub) if task.module.strip() == module]
    if not rows:
        return None
    by_id = {task.id: task for task in rows}
    levels: dict[str, int] = {}

    def level_of(task: Task, stack: set[str]) -> int:
        cached = levels.get(task.id)
        if cached is not None:
            return cached
        if task.id in stack:
            return 0
        next_stack = set(stack)
        next_stack.add(task.id)
        dependencies = [item for item in task.depends_on if item in by_id]
        value = (
            1 + max(level_of(by_id[item], next_stack) for item in dependencies)
            if dependencies
            else 0
        )
        levels[task.id] = value
        return value

    for task in rows:
        level_of(task, set())
    ordered = sorted(rows, key=lambda task: (levels.get(task.id, 0), task.title.lower()))
    return {
        "module": module,
        "open": sum(
            1
            for task in rows
            if task.status not in {TaskStatus.done, TaskStatus.archived}
        ),
        "done": sum(
            1
            for task in rows
            if task.status in {TaskStatus.done, TaskStatus.archived}
        ),
        "total": len(rows),
        "tasks": [
            {
                "id": task.id,
                "title": task.title,
                "status": task.status.value,
                "depends_on": [
                    item for item in task.depends_on if item in by_id
                ],
                "level": levels.get(task.id, 0),
            }
            for task in ordered
        ],
    }


def _plan_prompt(module: str, goal: str, project, existing: list[Task]) -> str:
    types = ", ".join(item.value for item in TaskType)
    existing_text = (
        "\n".join(f"- {task.title} [{task.status.value}]" for task in existing[:40])
        or "- none"
    )
    return (
        "You are the module architect inside Kova Hub. Break a module goal into a "
        "small, concrete implementation plan. Each task will later be executed by a "
        "separate implementation agent and reviewed independently.\n\n"
        f"Project: {project.name}\nEngine: {project.engine.value}\n"
        f"Module: {module}\nGoal: {goal}\n\n"
        f"Existing tasks in the project:\n{existing_text}\n\n"
        "Rules:\n"
        "- Produce 2 to 8 tasks with clear, non-overlapping scope.\n"
        "- Order tasks so each dependency appears earlier in the array.\n"
        "- depends_on contains zero-based indexes of earlier tasks only.\n"
        "- Every task needs a verifiable goal and 2-5 concrete acceptance criteria.\n"
        f"- type must be one of: {types}. Use code for implementation work.\n"
        "- Do not create tasks outside the module goal.\n\n"
        "Return ONLY valid JSON, no markdown fence:\n"
        '{"tasks":[{"title":"...","type":"code","goal":"...",'
        '"criteria":["..."],"depends_on":[0]}]}'
    )


def _planner_text(
    provider_id: str,
    prompt: str,
    cwd: Path,
    model: str = "",
) -> str:
    provider = get_provider(provider_id)
    if provider is None:
        raise ValueError("planner provider not found")
    model = _model_for(provider_id, model)
    if str(provider.get("kind") or "cli") == "api":
        from .api_provider import run_chat as run_api_chat

        key = get_secret(provider_id)
        if not key and not provider.get("local_api"):
            raise ValueError("planner API key is missing")
        output, _usage = run_api_chat(
            {**provider, "api_model": model or provider.get("api_model") or ""},
            prompt,
            key,
            system="You are a software architect. Return JSON only.",
        )
        return output
    read_only = list(provider.get("read_only_args") or [])
    args = (
        read_only
        or list(provider.get("chat_args") or [])
        or list(provider.get("args") or [])
    )
    if not args:
        raise ValueError("planner provider has no chat arguments")
    args = harden_chat_args(provider, args)
    command_provider = dict(provider)
    if read_only:
        command_provider["read_only_args"] = args
    else:
        command_provider["args"] = args
    argv = build_command(
        command_provider,
        prompt,
        model,
        read_only=bool(read_only),
        prompt_via_stdin=bool(provider.get("prompt_via_stdin")),
    )
    process = subprocess.Popen(
        argv,
        cwd=str(cwd),
        stdin=subprocess.PIPE if provider.get("prompt_via_stdin") else subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=prepare_chat_env(provider, provider_env(), str(cwd)),
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    try:
        if provider.get("prompt_via_stdin") and process.stdin is not None:
            process.stdin.write(prompt)
            process.stdin.close()
        output, _ = process.communicate(timeout=900)
    except subprocess.TimeoutExpired:
        process.kill()
        raise RuntimeError("planner timed out")
    if process.returncode != 0:
        raise RuntimeError(f"planner failed with exit code {process.returncode}")
    return str(parse_output(output, provider).get("display") or output)


def _parse_plan(text: str) -> list[dict[str, Any]]:
    decoder = json.JSONDecoder()
    source = text or ""
    for match in re.finditer(r"\{", source):
        try:
            payload, _ = decoder.raw_decode(source[match.start() :])
        except ValueError:
            continue
        if not isinstance(payload, dict) or not isinstance(payload.get("tasks"), list):
            continue
        rows: list[dict[str, Any]] = []
        for raw in payload["tasks"]:
            if not isinstance(raw, dict):
                continue
            title = str(raw.get("title") or "").strip()[:200]
            if not title:
                continue
            raw_type = str(raw.get("type") or "code").strip().lower()
            task_type = (
                raw_type if raw_type in TaskType._value2member_map_ else "code"
            )
            criteria_raw = raw.get("criteria") or []
            if isinstance(criteria_raw, str):
                criteria_raw = [criteria_raw]
            criteria = [
                str(item).strip()[:300]
                for item in criteria_raw
                if str(item).strip()
            ][:12]
            depends_raw = raw.get("depends_on") or []
            if not isinstance(depends_raw, list):
                depends_raw = []
            depends: list[int] = []
            for item in depends_raw:
                try:
                    index = int(item)
                except (TypeError, ValueError):
                    continue
                if 0 <= index < len(rows) and index not in depends:
                    depends.append(index)
            rows.append(
                {
                    "title": title,
                    "type": task_type,
                    "goal": str(raw.get("goal") or "").strip()[:4000],
                    "criteria": criteria,
                    "depends_on": depends,
                }
            )
        if rows:
            return rows
    raise ValueError("planner returned no tasks; expected JSON with a tasks array")


def generate_plan(
    hub: Path,
    module: str,
    goal: str,
    provider_id: str,
    max_tasks: int = 8,
    model: str = "",
) -> list[Task]:
    module = module.strip()[:120]
    goal = goal.strip()[:8000]
    if not module:
        raise ValueError("module name is required")
    if not goal:
        raise ValueError("module goal is required")
    existing = [
        task
        for task in list_tasks(hub)
        if task.module.strip() == module and task.status != TaskStatus.archived
    ]
    if existing:
        raise ValueError("module already has tasks; choose another name")
    project = load_project(hub)
    output = _planner_text(
        provider_id,
        _plan_prompt(module, goal, project, list_tasks(hub)),
        hub.parent,
        model,
    )
    rows = _parse_plan(output)[: max(2, min(12, max_tasks))]
    if any(
        task.module.strip() == module and task.status != TaskStatus.archived
        for task in list_tasks(hub)
    ):
        raise ValueError("module already has tasks; choose another name")
    created: list[Task] = []
    for index, row in enumerate(rows):
        task_type = TaskType(row["type"])
        task = Task(
            title=row["title"],
            type=task_type,
            engine=(
                Engine.generic
                if task_type in {TaskType.design, TaskType.document}
                else project.engine
            ),
            goal=row["goal"] or row["title"],
            criteria=[
                Criterion(text=item)
                for item in (
                    row["criteria"]
                    or [f"Implementation satisfies: {row['title']}"]
                )
            ],
            module=module,
            depends_on=[
                created[item].id
                for item in row["depends_on"]
                if 0 <= item < index and item < len(created)
            ],
        )
        save_task(hub, task)
        created.append(task)
    append_event(
        hub,
        LedgerEvent(
            type="autopilot.module_planned",
            subject=module,
            actor="Kova Planner",
            data={
                "module": module,
                "tasks": len(created),
                "provider": provider_id,
            },
        ),
    )
    return created


def begin_run(hub: Path, config: AutopilotConfig) -> None:
    if not reviewer_is_independent(config):
        raise ValueError(
            "reviewer must differ from implementer by provider or model"
        )
    tasks = module_tasks(hub, config.module)
    if not tasks:
        raise ValueError("module has no open tasks")
    state = load_autopilot(hub)
    state.config = config
    state.run = AutopilotRun(
        status="queued",
        module=config.module,
        started_at=utc_now(),
        entries=[
            AutopilotEntry(task_id=task.id, task_title=task.title)
            for task in tasks
        ],
    )
    save_autopilot(hub, state)
    _start_thread(hub, config, tasks)


def _start_thread(hub: Path, config: AutopilotConfig, tasks: list) -> None:
    global _THREAD
    _STOP.clear()
    thread = threading.Thread(
        target=_execute,
        args=(hub, config, [task.id for task in tasks]),
        daemon=True,
        name="kova-autopilot",
    )
    with _STATE_LOCK:
        _THREAD = thread
    thread.start()


def _wait_run(hub: Path, run_id: str, deadline: float) -> dict[str, Any] | None:
    while time.monotonic() < deadline:
        if _STOP.is_set():
            try:
                runner.cancel_run(hub, run_id)
            except (OSError, RuntimeError):
                pass
            return runner.get_run(hub, run_id)
        current = runner.get_run(hub, run_id)
        if current and str(current.get("status") or "") in _TERMINAL:
            return current
        time.sleep(1)
    return runner.get_run(hub, run_id)


def _patch_text(hub: Path, run: dict[str, Any]) -> str:
    chunks: list[str] = []
    for change in run.get("changes") or []:
        path = str(change.get("path") or "")
        patch_path = str(change.get("patch_path") or "")
        if not patch_path:
            chunks.append(f"{path}: binary or too large")
            continue
        try:
            patch = resolve_inside(hub, Path(patch_path)).read_text(
                encoding="utf-8", errors="replace"
            )
        except (OSError, ValueError):
            chunks.append(f"{path}: patch unavailable")
            continue
        chunks.append(patch)
    text = "\n".join(chunks)
    return text[:MAX_REVIEW_CHARS]


def _review_prompt(task, run: dict[str, Any], quality: dict[str, Any] | None) -> str:
    criteria = "\n".join(f"- {item.text}" for item in task.criteria) or "- none"
    definition = "\n".join(f"- {item.text}" for item in task.definition) or "- none"
    quality_text = json.dumps(quality or {}, ensure_ascii=False)[:4000]
    diff = _patch_text(Path(run.get("_hub") or "."), run) if run.get("_hub") else ""
    return (
        "You are an independent code reviewer. Review the implementation diff against the task.\n"
        "Do not edit files. Do not run commands. Judge only the evidence below.\n\n"
        f"## Task\n{task.title}\n\n{task.goal}\n\n"
        f"## Criteria\n{criteria}\n\n## Definition of Done\n{definition}\n\n"
        f"## Quality gate\n{quality_text}\n\n"
        f"## Diff\n{diff or '(no textual diff)'}\n\n"
        "Return ONLY valid JSON, no markdown fence:\n"
        '{"verdict":"approved|rework|blocked","summary":"one sentence","issues":["blocking issue"]}\n'
        "Use approved only when the diff satisfies the task and no blocking issue remains. "
        "Use blocked when the task cannot be reviewed or is outside its boundaries."
    )


def _parse_review(text: str) -> dict[str, Any]:
    match = re.search(r"\{.*\}", text or "", re.DOTALL)
    if match:
        try:
            payload = json.loads(match.group(0))
        except ValueError:
            payload = None
        if isinstance(payload, dict):
            verdict = str(payload.get("verdict") or "").lower()
            if verdict in {"approved", "rework", "blocked"}:
                issues = [
                    str(item).strip()[:1000]
                    for item in (payload.get("issues") or [])
                    if str(item).strip()
                ][:10]
                return {
                    "verdict": verdict,
                    "summary": str(payload.get("summary") or "")[:1000],
                    "issues": issues,
                }
    upper = (text or "").upper()
    if "APPROVED" in upper and "REWORK" not in upper:
        return {"verdict": "approved", "summary": "Approved by reviewer", "issues": []}
    if "REWORK" in upper:
        return {
            "verdict": "rework",
            "summary": "Reviewer requested changes",
            "issues": [(text or "").strip()[:2000]],
        }
    return {
        "verdict": "blocked",
        "summary": "Reviewer returned no valid verdict",
        "issues": [(text or "").strip()[:2000]],
    }


def _run_reviewer(
    hub: Path,
    provider_id: str,
    task,
    run: dict[str, Any],
    quality: dict[str, Any] | None,
    model: str = "",
) -> dict[str, Any]:
    provider = get_provider(provider_id)
    if provider is None:
        raise RuntimeError("reviewer provider not found")
    worktree = str(run.get("worktree_path") or "")
    cwd = Path(worktree) if worktree and Path(worktree).is_dir() else hub.parent
    # The diff reader uses the hub path, not the provider cwd.
    review_run = dict(run)
    review_run["_hub"] = str(hub)
    prompt = _review_prompt(task, review_run, quality)
    model = _model_for(provider_id, model, str(task.run_model or ""))
    if str(provider.get("kind") or "cli") == "api":
        from .api_provider import run_chat as run_api_chat

        key = get_secret(provider_id)
        if not key and not provider.get("local_api"):
            raise RuntimeError("reviewer API key is missing")
        output, _usage = run_api_chat(
            {**provider, "api_model": model or provider.get("api_model") or ""},
            prompt,
            key,
            system="You are a strict code reviewer. Return JSON only.",
        )
        return _parse_review(output)
    review_provider = dict(provider)
    read_args = list(review_provider.get("read_only_args") or [])
    if not read_args:
        read_args = list(review_provider.get("chat_args") or [])
    if not read_args:
        raise RuntimeError("reviewer provider has no read-only arguments")
    read_args = harden_chat_args(review_provider, read_args)
    argv = build_command(
        {**review_provider, "read_only_args": read_args},
        prompt,
        model,
        read_only=True,
        prompt_via_stdin=bool(review_provider.get("prompt_via_stdin")),
    )
    process = subprocess.Popen(
        argv,
        cwd=str(cwd),
        stdin=subprocess.PIPE if review_provider.get("prompt_via_stdin") else subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=prepare_chat_env(review_provider, provider_env(), str(cwd)),
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    try:
        if review_provider.get("prompt_via_stdin") and process.stdin is not None:
            process.stdin.write(prompt)
            process.stdin.close()
        output, _ = process.communicate(timeout=1800)
    except subprocess.TimeoutExpired:
        process.kill()
        raise RuntimeError("reviewer timed out")
    if process.returncode != 0:
        raise RuntimeError(f"reviewer failed with exit code {process.returncode}")
    display = str(parse_output(output, review_provider).get("display") or output)
    return _parse_review(display)


def _mark_review(
    hub: Path,
    review_id: str,
    review_status: ReviewStatus,
    task_status: TaskStatus,
    event: str,
) -> None:
    if not review_id:
        return
    try:
        from ..api.routes.review import _resolve

        _resolve(review_id, hub, review_status, task_status, event)
    except Exception:
        if task_status is not TaskStatus.done:
            raise


def _accept_run(hub: Path, run_id: str, review_id: str) -> None:
    record = runner.get_run(hub, run_id) or {}
    worktree = str(record.get("worktree_path") or "")
    if worktree:
        runner.apply_worktree_run(hub, run_id)
    _mark_review(
        hub,
        review_id,
        ReviewStatus.accepted,
        TaskStatus.done,
        "autopilot.accepted",
    )


def _execute(hub: Path, config: AutopilotConfig, task_ids: list[str]) -> None:
    state = load_autopilot(hub)
    run = state.run
    if run is None:
        return
    run.status = "running"
    save_autopilot(hub, state)
    failed = False
    try:
        for index, task_id in enumerate(task_ids):
            if _STOP.is_set():
                run.status = "stopped"
                break
            run.current_index = index
            entry = run.entries[index]
            task = get_task(hub, task_id)
            if task is None:
                entry.status = "skipped"
                entry.message = "task not found"
                save_autopilot(hub, state)
                continue
            if task.status in {TaskStatus.done, TaskStatus.archived}:
                entry.status = "skipped"
                entry.message = "already done"
                save_autopilot(hub, state)
                continue
            blocking = [
                dependency
                for dependency in task.depends_on
                if (get_task(hub, dependency) or TaskStatus.draft).status
                not in {TaskStatus.done, TaskStatus.archived}
            ]
            if blocking:
                entry.status = "blocked"
                entry.message = "waiting for dependencies"
                failed = True
                save_autopilot(hub, state)
                continue
            entry.status = "running"
            save_autopilot(hub, state)
            feedback = ""
            entry.rounds = 0
            while entry.rounds <= config.max_rounds:
                if _STOP.is_set():
                    run.status = "stopped"
                    break
                try:
                    record = runner.start_run(
                        hub,
                        task.id,
                        config.implementer_provider or None,
                        snapshot=True,
                        message=feedback
                        or "Autopilot: implement this task, keep changes inside its boundaries, and leave the result for review.",
                        model=_model_for(
                            config.implementer_provider,
                            config.implementer_model,
                            str(task.run_model or ""),
                        )
                        or None,
                    )
                except (OSError, RuntimeError, ValueError) as exc:
                    entry.status = "failed"
                    entry.message = str(exc)[:500]
                    failed = True
                    break
                run_id = str(record.get("id") or "")
                _ACTIVE_RUN["run_id"] = run_id
                entry.run_id = run_id
                save_autopilot(hub, state)
                result = _wait_run(hub, run_id, time.monotonic() + 2 * 60 * 60)
                _ACTIVE_RUN["run_id"] = ""
                if run.status == "stopped" or _STOP.is_set():
                    run.status = "stopped"
                    break
                if not result or str(result.get("status") or "") != "succeeded":
                    entry.status = "failed"
                    entry.message = (
                        str(result.get("error") or "run did not complete")
                        if result
                        else "run did not complete"
                    )[:500]
                    failed = True
                    break
                review_id = str(result.get("review_id") or "")
                entry.review_id = review_id
                quality = result.get("quality") or {}
                if not review_id:
                    entry.status = "blocked"
                    entry.message = "run produced no review"
                    failed = True
                    break
                try:
                    review = _run_reviewer(
                        hub,
                        config.reviewer_provider,
                        task,
                        {**result, "_hub": str(hub)},
                        quality,
                        config.reviewer_model,
                    )
                except (OSError, RuntimeError, ValueError) as exc:
                    entry.status = "blocked"
                    entry.message = f"reviewer: {exc}"[:500]
                    _mark_review(
                        hub,
                        review_id,
                        ReviewStatus.rework,
                        TaskStatus.blocked,
                        "autopilot.blocked",
                    )
                    failed = True
                    break
                if (
                    review["verdict"] == "approved"
                    and str(quality.get("status") or "") != "failed"
                ):
                    try:
                        _accept_run(hub, run_id, review_id)
                    except (OSError, RuntimeError, ValueError) as exc:
                        entry.status = "blocked"
                        entry.message = f"accept failed: {exc}"[:500]
                        failed = True
                        break
                    entry.status = "succeeded"
                    entry.message = review["summary"]
                    break
                issues = "; ".join(review.get("issues") or [])[:800]
                entry.message = issues or review.get("summary") or "rework requested"
                if entry.rounds < config.max_rounds:
                    _mark_review(
                        hub,
                        review_id,
                        ReviewStatus.rework,
                        TaskStatus.working,
                        "autopilot.rework",
                    )
                    entry.rounds += 1
                    feedback = (
                        "Autopilot reviewer requested changes. Fix only these blocking issues "
                        f"and keep the task boundaries:\n{issues}"
                    )
                    save_autopilot(hub, state)
                    continue
                _mark_review(
                    hub,
                    review_id,
                    ReviewStatus.rework,
                    TaskStatus.blocked,
                    "autopilot.blocked",
                )
                entry.status = "blocked"
                failed = True
                break
            save_autopilot(hub, state)
        if run.status != "stopped":
            run.status = "failed" if failed else "done"
    finally:
        run.finished_at = utc_now()
        if run.status == "running":
            run.status = "failed"
        _ACTIVE_RUN["run_id"] = ""
        save_autopilot(hub, state)
        append_event(
            hub,
            LedgerEvent(
                type="autopilot.finished",
                subject=run.id,
                actor="Kova",
                data={
                    "status": run.status,
                    "module": run.module,
                    "tasks": len(run.entries),
                    "succeeded": sum(1 for entry in run.entries if entry.status == "succeeded"),
                    "blocked": sum(1 for entry in run.entries if entry.status == "blocked"),
                },
            ),
        )


def scheduler_loop() -> None:
    last_fired = ""
    while True:
        try:
            hub = read_active_hub()
            if hub is not None:
                state = load_autopilot(hub)
                config = state.config
                running = state.run is not None and state.run.status in {"queued", "running"}
                if (
                    config.enabled
                    and config.module
                    and config.implementer_provider
                    and config.reviewer_provider
                    and not running
                    and not autopilot_running()
                ):
                    now = datetime.now()
                    minute = now.strftime("%H:%M")
                    stamp = f"{now.date().isoformat()} {minute}"
                    if minute == config.start_at and stamp != last_fired:
                        last_fired = stamp
                        begin_run(hub, config)
        except Exception:
            pass
        time.sleep(20)
