import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .. import __version__

from .routes import (
    agents,
    autopilot,
    architecture,
    assets,
    blender,
    changes,
    chats,
    code_graph,
    decisions,
    dependencies,
    doctor,
    engines,
    files,
    handoff,
    health,
    ledger,
    mcp,
    memory,
    night,
    project,
    project_brief,
    project_health,
    project_profile,
    projects,
    packages,
    packs,
    providers,
    quality,
    quality_gate,
    review,
    roblox,
    sandbox,
    skills,
    snapshots,
    style,
    summary,
    tasks,
    team,
    updates,
    workflows,
)

from ..config import ensure_cli_path
from ..i18n import reset_language, set_language

ALLOWED_ORIGINS = [
    "http://localhost:1420",
    "http://127.0.0.1:1420",
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
]


def create_app() -> FastAPI:
    ensure_cli_path()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        import threading

        from ..agents.autopilot import scheduler_loop as autopilot_scheduler_loop
        from ..agents.night import scheduler_loop
        from ..agents.runner import reconcile_runs
        from ..storage.projects import read_active_hub

        threading.Thread(
            target=scheduler_loop,
            daemon=True,
            name="kova-night-scheduler",
        ).start()
        threading.Thread(
            target=autopilot_scheduler_loop,
            daemon=True,
            name="kova-autopilot-scheduler",
        ).start()
        hub = read_active_hub()
        if hub is not None:
            try:
                reconcile_runs(hub)
            except OSError:
                pass
        yield
        from ..agents.runner import shutdown_runs

        shutdown_runs()

    app = FastAPI(
        title="Kova Core",
        version=__version__,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.include_router(health.router)
    app.include_router(architecture.router)
    app.include_router(project.router)
    app.include_router(project_brief.router)
    app.include_router(project_health.router)
    app.include_router(project_profile.router)
    app.include_router(projects.router)
    app.include_router(packages.router)
    app.include_router(packs.router)
    app.include_router(tasks.router)
    app.include_router(team.router)
    app.include_router(assets.router)
    app.include_router(blender.router)
    app.include_router(review.router)
    app.include_router(quality.router)
    app.include_router(quality_gate.router)
    app.include_router(roblox.router)
    app.include_router(snapshots.router)
    app.include_router(style.router)
    app.include_router(night.router)
    app.include_router(autopilot.router)
    app.include_router(doctor.router)
    app.include_router(engines.router)
    app.include_router(sandbox.router)
    app.include_router(ledger.router)
    app.include_router(memory.router)
    app.include_router(summary.router)
    app.include_router(updates.router)
    app.include_router(workflows.router)
    app.include_router(providers.router)
    app.include_router(mcp.router)
    app.include_router(skills.router)
    app.include_router(agents.router)
    app.include_router(chats.router)
    app.include_router(changes.router)
    app.include_router(code_graph.router)
    app.include_router(decisions.router)
    app.include_router(dependencies.router)
    app.include_router(handoff.router)
    app.include_router(files.router)

    bridge_paths = {
        "/roblox/commands",
        "/roblox/results",
        "/roblox/event",
        "/roblox/status",
    }

    @app.middleware("http")
    async def request_language(request: Request, call_next):
        token = set_language(
            request.headers.get("x-kova-language")
            or request.query_params.get("lang")
        )
        try:
            return await call_next(request)
        finally:
            reset_language(token)

    @app.middleware("http")
    async def require_token(request: Request, call_next):
        token = os.environ.get("KOVA_CORE_TOKEN", "")
        path = request.url.path
        media = request.method == "GET" and (
            path.endswith("/preview")
            or path.endswith("/viewer")
            or path.endswith("/cover")
            or path.endswith("/screenshot")
            or path.endswith("/events")
            or path.endswith("/file")
            or path == "/files/raw"
            or "/attachments/" in path
        )
        if (
            token
            and request.method != "OPTIONS"
            and path != "/health"
            and path not in bridge_paths
        ):
            provided = request.headers.get("x-kova-token", "")
            if not provided and media:
                provided = request.query_params.get("token", "")
            if provided != token:
                return JSONResponse({"detail": "invalid token"}, status_code=401)
        return await call_next(request)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_origin_regex=r"vscode-webview://.*|http://(localhost|127\.0\.0\.1):\d+",
        allow_methods=["*"],
        allow_headers=["*"],
    )

    return app
