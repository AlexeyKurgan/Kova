import json
import re
import subprocess
import urllib.request
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ...agents.api_provider import last_limits
from ...agents.usage import token_total, usage_summary
from ...agents.capabilities import clear_capabilities, get_capabilities, probe_provider
from ...agents.model_catalog import catalog_for_provider
from ... import opencode_usage
from ...agents.providers import (
    PRESETS,
    catalog as provider_catalog,
    default_provider_id,
    delete_provider,
    discover_models,
    get_provider,
    list_providers,
    update_provider,
)
from ...chats import list_chats
from ...project_readiness import provider_setup_hint
from ...security.secrets import get_secret
from ...storage.projects import load_project
from ..deps import require_hub

router = APIRouter(prefix="/providers", tags=["providers"])


class ProviderCapabilities(BaseModel):
    checked: bool = False
    checked_at: str = ""
    source: str = ""
    version: str = ""
    supports_model: bool = False
    supports_resume: bool = False
    supports_json: bool = False
    supports_permissions: bool = False
    supports_non_interactive: bool = False
    flags: list[str] = Field(default_factory=list)
    note: str = ""


class ProviderInfo(BaseModel):
    id: str
    name: str
    kind: str = "cli"
    command: str = ""
    args: list[str] = Field(default_factory=list)
    enabled: bool = True
    installed: bool = False
    path: str = ""
    version: str = ""
    builtin: bool = False
    description: str = ""
    url: str = ""
    install_command: str = ""
    auth_command: str = ""
    timeout: int = 1800
    token_budget: int = 0
    models: list[str] = Field(default_factory=list)
    default_model: str = ""
    default_effort: str = "auto"
    models_args: list[str] = Field(default_factory=list)
    read_only_args: list[str] = Field(default_factory=list)
    chat_args: list[str] = Field(default_factory=list)
    prompt_via_stdin: bool = False
    resume_args: list[str] = Field(default_factory=list)
    session_regex: str = ""
    output_mode: str = "auto"
    api_url: str = ""
    api_model: str = ""
    api_style: str = "openai"
    api_max_tokens: int = 4096
    catalog_id: str = ""
    gcp_project: str = ""
    gcp_region: str = "us-central1"
    aws_region: str = "us-east-1"
    has_key: bool = False
    local_api: bool = False
    capabilities: ProviderCapabilities = Field(default_factory=ProviderCapabilities)
    default: bool = False


class ProvidersResponse(BaseModel):
    providers: list[ProviderInfo]
    default_provider: str


class UpdateProviderRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    command: str | None = None
    args: list[str] | None = None
    enabled: bool | None = None
    timeout: int | None = None
    token_budget: int | None = None
    models: list[str] | None = None
    default_model: str | None = None
    default_effort: str | None = None
    models_args: list[str] | None = None
    read_only_args: list[str] | None = None
    resume_args: list[str] | None = None
    session_regex: str | None = None
    output_mode: str | None = None
    kind: str | None = None
    api_url: str | None = None
    api_model: str | None = None
    api_style: str | None = None
    api_max_tokens: int | None = None
    catalog_id: str | None = None
    gcp_project: str | None = None
    gcp_region: str | None = None
    aws_region: str | None = None
    api_key: str | None = None
    delete_key: bool = False
    set_default: bool = False


class CreateProviderRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    command: str = Field(default="", max_length=500)
    args: list[str] = Field(default_factory=list)
    description: str = ""
    timeout: int = 1800
    token_budget: int = 0
    models: list[str] = Field(default_factory=list)
    default_model: str = ""
    default_effort: str = "auto"
    models_args: list[str] = Field(default_factory=list)
    read_only_args: list[str] = Field(default_factory=list)
    resume_args: list[str] = Field(default_factory=list)
    session_regex: str = ""
    output_mode: str = "auto"
    kind: str = "cli"
    api_url: str = ""
    api_model: str = ""
    api_style: str = "openai"
    api_max_tokens: int = 4096
    catalog_id: str = ""
    gcp_project: str = ""
    gcp_region: str = "us-central1"
    aws_region: str = "us-east-1"
    api_key: str = ""
    set_default: bool = False


def _slug(name: str) -> str:
    value = re.sub(r"[^a-z0-9_-]+", "-", name.strip().lower()).strip("-_")
    return value or "custom"


def _provider_info(row: dict) -> ProviderInfo:
    setup = provider_setup_hint(row)
    return ProviderInfo(
        **row,
        install_command=setup["install"],
        auth_command=setup["auth"],
        capabilities=ProviderCapabilities(**get_capabilities(str(row.get("id") or ""))),
    )


@router.get("", response_model=ProvidersResponse)
def get_providers() -> ProvidersResponse:
    rows, default = list_providers()
    return ProvidersResponse(
        providers=[_provider_info(row) for row in rows],
        default_provider=default,
    )


@router.patch("/{provider_id}", response_model=ProviderInfo)
def update_provider_route(provider_id: str, payload: UpdateProviderRequest) -> ProviderInfo:
    if get_provider(provider_id) is None:
        raise HTTPException(status_code=404, detail="provider not found")
    updates = payload.model_dump(exclude_unset=True)
    if "command" in updates or "args" in updates:
        clear_capabilities(provider_id)
    row = update_provider(provider_id, updates)
    if row is None:
        raise HTTPException(status_code=400, detail="provider not updated")
    return _provider_info(row)


@router.post("", response_model=ProviderInfo, status_code=201)
def create_provider_route(payload: CreateProviderRequest) -> ProviderInfo:
    provider_id = _slug(payload.name)
    if provider_id in PRESETS or get_provider(provider_id) is not None:
        raise HTTPException(status_code=409, detail="провайдер с таким именем уже есть")
    row = update_provider(
        provider_id,
        {
            "name": payload.name,
            "command": payload.command,
            "args": payload.args,
            "description": payload.description,
            "timeout": payload.timeout,
            "token_budget": payload.token_budget,
            "models": payload.models,
            "default_model": payload.default_model,
            "models_args": payload.models_args,
            "read_only_args": payload.read_only_args,
            "resume_args": payload.resume_args,
            "session_regex": payload.session_regex,
            "output_mode": payload.output_mode,
            "kind": payload.kind,
            "api_url": payload.api_url,
            "api_model": payload.api_model,
            "api_style": payload.api_style,
            "api_max_tokens": payload.api_max_tokens,
            "catalog_id": payload.catalog_id,
            "gcp_project": payload.gcp_project,
            "gcp_region": payload.gcp_region,
            "aws_region": payload.aws_region,
            "api_key": payload.api_key,
            "set_default": payload.set_default,
        },
    )
    if row is None:
        raise HTTPException(status_code=400, detail="provider not created")
    if (
        row.get("kind") == "api"
        and payload.api_key
        and row.get("api_style") in {"openai", "anthropic", "google"}
    ):
        try:
            models = discover_models(row)
        except (RuntimeError, OSError, subprocess.SubprocessError):
            models = []
        if models:
            preferred = str(
                row.get("api_model") or row.get("default_model") or ""
            ).strip()
            if preferred not in models:
                preferred = models[0]
            updated = update_provider(
                provider_id,
                {
                    "models": models,
                    "default_model": preferred,
                    "api_model": row.get("api_model") or preferred,
                },
            )
            if updated is not None:
                row = updated
    return _provider_info(row)


LIMIT_LINKS: dict[str, tuple[str, str]] = {
    "google": ("Открыть Google AI Studio", "https://aistudio.google.com/"),
    "openai": ("Открыть лимиты OpenAI", "https://platform.openai.com/usage"),
    "anthropic": ("Открыть лимиты Anthropic", "https://console.anthropic.com/settings/usage"),
    "openrouter": ("Открыть ключи OpenRouter", "https://openrouter.ai/settings/keys"),
    "deepseek": ("Открыть лимиты DeepSeek", "https://platform.deepseek.com/usage"),
    "xai": ("Открыть консоль xAI", "https://console.x.ai/"),
    "zai": ("Открыть лимиты Z.AI", "https://open.bigmodel.cn/usercenter/apiusage"),
    "mistral": ("Открыть лимиты Mistral", "https://console.mistral.ai/usage"),
    "opencode": ("Открыть OpenCode", "https://opencode.ai/"),
    "codex": ("Открыть ChatGPT", "https://chatgpt.com/"),
    "claude": ("Открыть лимиты Claude", "https://claude.ai/settings/usage"),
    "gemini": ("Открыть лимиты Gemini", "https://gemini.google.com/usage"),
}


def _limit_meta(provider: dict) -> tuple[list[dict[str, str]], str]:
    catalog_id = str(provider.get("catalog_id") or provider.get("id") or "")
    label_url = LIMIT_LINKS.get(catalog_id)
    links = (
        [{"label": label_url[0], "url": label_url[1]}] if label_url is not None else []
    )
    if provider.get("kind") != "api":
        note = (
            "Лимиты подписки (5 часов / неделя) хранятся в аккаунте провайдера. "
            "CLI не отдаёт их через API."
        )
        if provider.get("id") == "opencode":
            note += " Локальная статистика: команда opencode stats."
        return links, note
    if provider.get("local_api"):
        return links, "Локальная модель — внешних лимитов провайдера нет."
    if catalog_id == "google":
        return (
            links,
            "Google AI Studio не отдаёт остаток квоты по API-ключу. "
            "Точные лимиты — в AI Studio / Gemini; здесь показан локальный расход Kova.",
        )
    return (
        links,
        "Провайдер не отдаёт остаток квоты по обычному API-ключу. "
        "Точные лимиты — в консоли провайдера; здесь показан локальный расход Kova.",
    )


def _json_get(url: str, key: str) -> dict:
    request = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {key}",
            "Accept": "application/json",
            "Accept-Encoding": "identity",
        },
    )
    with urllib.request.urlopen(request, timeout=8) as response:
        payload = json.loads(response.read(2_000_000).decode("utf-8", errors="replace"))
    return payload if isinstance(payload, dict) else {}


def _remote_limits(provider: dict) -> dict | None:
    if provider.get("kind") != "api" or provider.get("local_api"):
        return None
    key = get_secret(str(provider.get("id") or ""))
    if not key:
        return {"kind": "unavailable", "note": "API-ключ не сохранён."}
    url = str(provider.get("api_url") or "")
    try:
        if "openrouter.ai" in url:
            data = _json_get("https://openrouter.ai/api/v1/key", key).get("data") or {}
            used = data.get("usage")
            limit = data.get("limit")
            remaining = data.get("limit_remaining")
            if remaining is None and isinstance(limit, (int, float)) and isinstance(used, (int, float)):
                remaining = max(0, float(limit) - float(used))
            return {
                "kind": "openrouter",
                "label": "OpenRouter",
                "used": used,
                "limit": limit,
                "remaining": remaining,
                "free": data.get("is_free_tier"),
                "note": "Лимит ключа OpenRouter в долларах." if limit else "Лимит ключа не задан.",
            }
        if "deepseek" in url:
            data = _json_get("https://api.deepseek.com/user/balance", key)
            balances = data.get("balance_infos")
            return {
                "kind": "deepseek",
                "label": "DeepSeek",
                "balances": balances if isinstance(balances, list) else [],
                "available": data.get("is_available"),
                "note": "Баланс аккаунта DeepSeek.",
            }
    except Exception as exc:
        return {"kind": "error", "note": f"Не удалось получить лимиты: {str(exc)[:180]}"}
    observed = last_limits(str(provider.get("id") or ""))
    if observed:
        return {
            "kind": "headers",
            "label": str(provider.get("name") or provider.get("id") or "Провайдер"),
            "observed": observed,
            "note": "Данные из последнего ответа API. Обновляются после каждого запроса.",
        }
    return None


def _usage_windows(hub: Path, provider_id: str, chats: list[dict]) -> dict:
    from datetime import datetime, timedelta

    now = datetime.now().astimezone()
    hour_start = now - timedelta(hours=1)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = day_start - timedelta(days=29)
    windows = {
        "hour": {"tokens": 0, "chats": 0, "runs": 0},
        "day": {"tokens": 0, "chats": 0, "runs": 0},
        "month": {"tokens": 0, "chats": 0, "runs": 0},
    }

    def add(value: datetime, tokens: int, kind: str) -> None:
        for key, start in (("hour", hour_start), ("day", day_start), ("month", month_start)):
            if value >= start:
                windows[key]["tokens"] += tokens
                windows[key][kind] += 1

    for chat in chats:
        raw = str(chat.get("updated_at") or chat.get("created_at") or "")
        try:
            moment = datetime.fromisoformat(raw)
        except ValueError:
            continue
        if moment.tzinfo is None:
            moment = moment.astimezone()
        add(moment, int(chat.get("used_tokens") or 0), "chats")
    try:
        from ...agents.runner import list_runs_raw

        for run in list_runs_raw(hub):
            if str(run.get("provider_id") or "") != provider_id:
                continue
            raw = str(run.get("finished_at") or run.get("started_at") or run.get("created_at") or "")
            try:
                moment = datetime.fromisoformat(raw)
            except ValueError:
                continue
            if moment.tzinfo is None:
                moment = moment.astimezone()
            add(moment, int(token_total(run.get("usage")) or 0), "runs")
    except Exception:
        pass
    return windows


@router.get("/{provider_id}/limits")
def provider_limits_route(
    provider_id: str,
    model: str = "",
    hub: Path = Depends(require_hub),
) -> dict:
    provider = get_provider(provider_id)
    if provider is None:
        raise HTTPException(status_code=404, detail="provider not found")
    project = load_project(hub)
    usage = usage_summary(hub, int(project.token_budget or 0))
    run_row = next(
        (row for row in usage.get("providers", []) if row.get("id") == provider_id),
        None,
    )
    default_id = default_provider_id()
    chats = [
        row
        for row in list_chats(hub)
        if row.get("provider_id") == provider_id
        or (not row.get("provider_id") and provider_id == default_id)
    ]
    chat_tokens = sum(int(row.get("used_tokens") or 0) for row in chats)
    run_tokens = int((run_row or {}).get("used") or 0)
    local_tokens = chat_tokens + run_tokens
    budget = int(usage.get("budget") or 0)
    project_used = int(usage.get("used") or 0) + chat_tokens
    links, note = _limit_meta(provider)
    return {
        "provider": {
            "id": provider_id,
            "name": provider.get("name") or provider_id,
            "kind": provider.get("kind") or "cli",
            "catalog_id": provider.get("catalog_id") or "",
        },
        "model": model or provider.get("default_model") or provider.get("api_model") or "",
        "local": {
            "used": local_tokens,
            "chat_tokens": chat_tokens,
            "run_tokens": run_tokens,
            "chats": len(chats),
            "runs": int((run_row or {}).get("known_runs") or 0)
            + int((run_row or {}).get("unknown_runs") or 0),
        },
        "project": {
            "budget": budget,
            "used": project_used,
            "remaining": max(0, budget - project_used) if budget > 0 else None,
            "exhausted": bool(budget > 0 and project_used >= budget),
        },
        "remote": _remote_limits(provider),
        "windows": _usage_windows(hub, provider_id, chats),
        "opencode": (
            opencode_usage.usage_summary()
            if provider_id.startswith("opencode")
            else {"available": False}
        ),
        "quotas": opencode_usage.quota_snapshots() if provider_id.startswith("opencode") else [],
        "links": links,
        "note": note,
    }


@router.get("/catalog")
def provider_catalog_route() -> dict:
    return {"providers": provider_catalog()}


@router.get("/{provider_id}/catalog")
def provider_model_catalog(provider_id: str) -> dict:
    provider = get_provider(provider_id)
    if provider is None:
        raise HTTPException(status_code=404, detail="provider not found")
    return {"groups": catalog_for_provider(provider)}


@router.post("/{provider_id}/models")
def discover_provider_models(provider_id: str) -> dict:
    provider = get_provider(provider_id)
    if provider is None:
        raise HTTPException(status_code=404, detail="provider not found")
    try:
        models = discover_models(provider)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except (RuntimeError, OSError, subprocess.SubprocessError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"models": models, "source": provider.get("kind")}


@router.delete("/{provider_id}", status_code=204)
def delete_provider_route(provider_id: str) -> None:
    if get_provider(provider_id) is None:
        raise HTTPException(status_code=404, detail="provider not found")
    if not delete_provider(provider_id):
        raise HTTPException(status_code=400, detail="встроенный пресет нельзя удалить")


@router.post("/{provider_id}/check", response_model=ProviderInfo)
def check_provider(provider_id: str) -> ProviderInfo:
    row = get_provider(provider_id)
    if row is None:
        raise HTTPException(status_code=404, detail="provider not found")
    probe_provider(row)
    return _provider_info(row)
