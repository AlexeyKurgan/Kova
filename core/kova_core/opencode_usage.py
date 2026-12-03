"""Read OpenCode's local usage database and quota snapshots.

OpenCode stores session messages in ``opencode.db``. This module is a small,
read-only Python port of the usage aggregation used by the MIT-licensed
``gaboe/opencode-usage`` project. It never starts OpenCode and never uploads
local data.
"""
from __future__ import annotations

import json
import os
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any


def database_path() -> Path | None:
    candidates: list[Path] = []
    local = os.environ.get("LOCALAPPDATA")
    if local:
        candidates.append(Path(local) / "opencode" / "opencode.db")
    roaming = os.environ.get("APPDATA")
    if roaming:
        candidates.append(Path(roaming) / "opencode" / "opencode.db")
    xdg = os.environ.get("XDG_DATA_HOME")
    if xdg:
        candidates.append(Path(xdg) / "opencode" / "opencode.db")
    candidates.append(Path.home() / ".local" / "share" / "opencode" / "opencode.db")
    for path in candidates:
        if path.is_file():
            return path
    return None


def _token_total(tokens: dict[str, Any] | None) -> int:
    if not isinstance(tokens, dict):
        return 0
    total = 0
    for key in ("input", "output", "reasoning"):
        value = tokens.get(key)
        if isinstance(value, (int, float)):
            total += int(value)
    cache = tokens.get("cache")
    if isinstance(cache, dict):
        for key in ("read", "write"):
            value = cache.get(key)
            if isinstance(value, (int, float)):
                total += int(value)
    return total


def _cost(message: dict[str, Any]) -> float:
    value = message.get("cost")
    return float(value) if isinstance(value, (int, float)) and value >= 0 else 0.0


def usage_summary(now: datetime | None = None) -> dict[str, Any]:
    path = database_path()
    if path is None:
        return {"available": False, "note": "Локальная база OpenCode не найдена."}
    current = now or datetime.now().astimezone()
    hour_start = current.replace(minute=0, second=0, microsecond=0)
    day_start = current.replace(hour=0, minute=0, second=0, microsecond=0)
    # Rolling 30-day window; it is more useful than an empty calendar month.
    month_start = day_start - timedelta(days=29)
    start_ms = int(month_start.timestamp() * 1000)
    windows = {
        "hour": {"tokens": 0, "cost": 0.0, "messages": 0},
        "day": {"tokens": 0, "cost": 0.0, "messages": 0},
        "month": {"tokens": 0, "cost": 0.0, "messages": 0},
    }
    providers: dict[str, dict[str, Any]] = {}
    updated = ""
    try:
        connection = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True, timeout=2)
        try:
            rows = connection.execute(
                "SELECT time_created, data FROM message WHERE time_created >= ?",
                (start_ms,),
            ).fetchall()
        finally:
            connection.close()
    except (sqlite3.Error, OSError) as exc:
        return {"available": False, "note": f"Не удалось прочитать OpenCode: {str(exc)[:160]}"}

    for time_created, raw in rows:
        try:
            data = json.loads(raw) if isinstance(raw, str) else {}
        except ValueError:
            continue
        if not isinstance(data, dict) or data.get("role") != "assistant":
            continue
        tokens = data.get("tokens")
        if not isinstance(tokens, dict):
            continue
        stamp = data.get("time") if isinstance(data.get("time"), dict) else {}
        created = stamp.get("created") or time_created
        try:
            moment = datetime.fromtimestamp(int(created) / 1000, tz=current.tzinfo)
        except (ValueError, OSError, TypeError):
            continue
        total = _token_total(tokens)
        cost = _cost(data)
        model = data.get("model") if isinstance(data.get("model"), dict) else {}
        provider = str(model.get("providerID") or data.get("providerID") or "unknown")
        model_id = str(model.get("modelID") or data.get("modelID") or "unknown")
        for key, start in (("hour", hour_start), ("day", day_start), ("month", month_start)):
            if moment >= start:
                windows[key]["tokens"] += total
                windows[key]["cost"] += cost
                windows[key]["messages"] += 1
        row = providers.setdefault(
            provider,
            {"id": provider, "tokens": 0, "cost": 0.0, "messages": 0, "models": set()},
        )
        row["tokens"] += total
        row["cost"] += cost
        row["messages"] += 1
        row["models"].add(model_id)
        updated = max(updated, moment.isoformat(timespec="seconds"))
    for row in providers.values():
        row["models"] = sorted(row["models"])[:8]
    return {
        "available": True,
        "path": str(path),
        "windows": windows,
        "providers": sorted(providers.values(), key=lambda item: item["tokens"], reverse=True),
        "updated_at": updated,
        "note": "Расход из локальной базы OpenCode. Это не остаток подписки.",
    }


def _read_json(path: Path) -> dict[str, Any] | None:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else None
    except (OSError, ValueError):
        return None


def _anthropic_quotas() -> list[dict[str, Any]]:
    paths = [
        Path.home() / ".config" / "opencode" / "anthropic-multi-account-state.json",
        Path.home() / ".local" / "share" / "opencode" / "multi-account-state.json",
    ]
    state = next((value for path in paths if (value := _read_json(path))), None)
    usage = state.get("usage") if isinstance(state, dict) else None
    if not isinstance(usage, dict):
        return []
    rows: list[dict[str, Any]] = []
    for account, values in usage.items():
        if not isinstance(values, dict):
            continue
        for key, label in (
            ("session5h", "5 часов"),
            ("weekly7d", "Неделя"),
            ("weekly7dSonnet", "Sonnet · неделя"),
        ):
            window = values.get(key)
            if not isinstance(window, dict):
                continue
            used = window.get("utilization")
            if not isinstance(used, (int, float)):
                continue
            rows.append(
                {
                    "source": "anthropic",
                    "label": f"{account} · {label}",
                    "used": max(0.0, min(1.0, float(used))),
                    "reset": window.get("reset"),
                }
            )
    return rows


def _antigravity_quotas() -> list[dict[str, Any]]:
    path = Path.home() / ".config" / "opencode" / "antigravity-accounts.json"
    data = _read_json(path)
    accounts = data.get("accounts") if isinstance(data, dict) else None
    if not isinstance(accounts, list):
        return []
    rows: list[dict[str, Any]] = []
    for account in accounts:
        if not isinstance(account, dict) or account.get("disabled"):
            continue
        quota = account.get("cachedQuota")
        if not isinstance(quota, dict):
            continue
        email = str(account.get("email") or "Аккаунт")
        for key, label in (
            ("claude", "Claude"),
            ("gemini-pro", "Gemini Pro"),
            ("gemini-flash", "Gemini Flash"),
        ):
            window = quota.get(key)
            if not isinstance(window, dict):
                continue
            remaining = window.get("remainingFraction")
            if not isinstance(remaining, (int, float)):
                continue
            rows.append(
                {
                    "source": "antigravity",
                    "label": f"{email} · {label}",
                    "used": max(0.0, min(1.0, 1.0 - float(remaining))),
                    "reset": window.get("resetTime"),
                }
            )
    return rows


def quota_snapshots() -> list[dict[str, Any]]:
    return [*_anthropic_quotas(), *_antigravity_quotas()]
