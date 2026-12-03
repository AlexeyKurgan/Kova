"""Minimal MCP stdio client used by the Agents workspace.

Servers are user-configured local commands. Each test or tool call starts a
short-lived process, performs the MCP handshake and terminates it. No server
process is kept alive between calls, which keeps the desktop app predictable.
"""

from __future__ import annotations

import json
import os
import queue
import re
import shutil
import subprocess
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from .. import __version__
from ..config import app_data_dir
from ..security.secrets import delete_secret, get_secret, set_secret

CONFIG_FILE = "mcp_servers.json"


def _config_path() -> Path:
    path = app_data_dir()
    path.mkdir(parents=True, exist_ok=True)
    return path / CONFIG_FILE


def _read() -> dict[str, Any]:
    path = _config_path()
    if not path.is_file():
        return {"servers": []}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"servers": []}
    if not isinstance(payload, dict):
        return {"servers": []}
    servers = payload.get("servers")
    if not isinstance(servers, list):
        return {"servers": []}
    return {"servers": [item for item in servers if isinstance(item, dict)]}


def _write(payload: dict[str, Any]) -> None:
    path = _config_path()
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def _slug(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return cleaned or f"mcp-{uuid.uuid4().hex[:8]}"


def _project_root() -> str:
    try:
        from ..storage.projects import read_active_hub

        hub = read_active_hub()
        return str(hub.parent) if hub is not None else ""
    except Exception:
        return ""


def _expand(value: str) -> str:
    root = _project_root()
    if "{project}" in value:
        if not root:
            raise McpError("открой проект, чтобы использовать {project}")
        value = value.replace("{project}", root)
    return value


def _resolve(command: str) -> str | None:
    if not command:
        return None
    expanded = os.path.expandvars(os.path.expanduser(command.strip()))
    if any(separator in expanded for separator in ("/", "\\")):
        return expanded if Path(expanded).is_file() else None
    return shutil.which(expanded)


def _argv(path: str, args: list[str]) -> list[str]:
    if os.name == "nt" and path.lower().endswith((".cmd", ".bat")):
        shell = os.environ.get("COMSPEC") or "cmd.exe"
        return [shell, "/c", path, *args]
    return [path, *args]


def _secret_name(server_id: str, key: str) -> str:
    return f"mcp:{server_id}:{key}"


def _env_keys(row: dict[str, Any]) -> list[str]:
    values = row.get("env_keys")
    if isinstance(values, list):
        return [str(item) for item in values if str(item).strip()]
    return [str(key) for key in (row.get("env") or {}).keys() if str(key).strip()]


def _launch_env(row: dict[str, Any]) -> dict[str, str]:
    server_id = str(row.get("id") or "")
    result: dict[str, str] = {}
    for key in _env_keys(row):
        value = get_secret(_secret_name(server_id, key))
        if value:
            result[key] = _expand(value)
    return result


def _server_info(row: dict[str, Any]) -> dict[str, Any]:
    command = str(row.get("command") or "")
    path = _resolve(command)
    return {
        "id": str(row.get("id") or ""),
        "name": str(row.get("name") or command or "MCP"),
        "command": command,
        "args": [str(item) for item in row.get("args") or []],
        "env_keys": _env_keys(row),
        "enabled": bool(row.get("enabled", True)),
        "timeout": int(row.get("timeout") or 30),
        "installed": path is not None,
        "path": path or "",
        "tools": list(row.get("tools") or []),
        "server": row.get("server") if isinstance(row.get("server"), dict) else None,
        "last_error": str(row.get("last_error") or ""),
        "last_checked_at": str(row.get("last_checked_at") or ""),
    }


def list_servers() -> list[dict[str, Any]]:
    payload = _read()
    return [_server_info(row) for row in payload["servers"]]


def get_server(server_id: str) -> dict[str, Any] | None:
    return next((row for row in _read()["servers"] if row.get("id") == server_id), None)


def create_server(payload: dict[str, Any]) -> dict[str, Any]:
    data = _read()
    name = str(payload.get("name") or "").strip()
    command = str(payload.get("command") or "").strip()
    if not name or not command:
        raise ValueError("name and command are required")
    server_id = _slug(name)
    if any(row.get("id") == server_id for row in data["servers"]):
        server_id = f"{server_id}-{uuid.uuid4().hex[:6]}"
    env_values = {
        str(key): str(value)
        for key, value in (payload.get("env") or {}).items()
        if isinstance(key, str)
    }
    for key, value in env_values.items():
        if value:
            set_secret(_secret_name(server_id, key), value)
    row = {
        "id": server_id,
        "name": name,
        "command": command,
        "args": [str(item) for item in payload.get("args") or [] if str(item)],
        "env_keys": [key for key, value in env_values.items() if value],
        "enabled": bool(payload.get("enabled", True)),
        "timeout": max(5, min(300, int(payload.get("timeout") or 30))),
        "tools": [],
    }
    data["servers"].append(row)
    _write(data)
    return _server_info(row)


def update_server(server_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
    data = _read()
    row = next((item for item in data["servers"] if item.get("id") == server_id), None)
    if row is None:
        return None
    if "name" in payload and str(payload["name"]).strip():
        row["name"] = str(payload["name"]).strip()
    if "command" in payload:
        row["command"] = str(payload["command"] or "").strip()
    if "args" in payload:
        row["args"] = [str(item) for item in payload.get("args") or [] if str(item)]
    if "env" in payload:
        values = {
            str(key): str(value)
            for key, value in (payload.get("env") or {}).items()
            if isinstance(key, str)
        }
        previous = set(_env_keys(row))
        current = {key for key, value in values.items() if value}
        for key in previous - current:
            delete_secret(_secret_name(server_id, key))
        for key in current:
            set_secret(_secret_name(server_id, key), values[key])
        row["env_keys"] = sorted(current)
        row.pop("env", None)
    if "enabled" in payload:
        row["enabled"] = bool(payload["enabled"])
    if "timeout" in payload:
        row["timeout"] = max(5, min(300, int(payload.get("timeout") or 30)))
    _write(data)
    return _server_info(row)


def delete_server(server_id: str) -> bool:
    data = _read()
    rows = data["servers"]
    filtered = [row for row in rows if row.get("id") != server_id]
    if len(filtered) == len(rows):
        return False
    data["servers"] = filtered
    _write(data)
    return True


class McpError(RuntimeError):
    pass


class StdioSession:
    def __init__(self, command: str, args: list[str], env: dict[str, str], timeout: int):
        path = _resolve(command)
        if path is None:
            raise McpError(f"команда не найдена: {command}")
        merged = {**os.environ, **{str(k): str(v) for k, v in env.items()}}
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        self.timeout = timeout
        self._counter = 0
        self._lines: queue.Queue[str] = queue.Queue()
        self._stderr: list[str] = []
        self.proc = subprocess.Popen(
            _argv(path, args),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            env=merged,
            creationflags=creationflags,
        )
        threading.Thread(target=self._read_stdout, daemon=True).start()
        threading.Thread(target=self._read_stderr, daemon=True).start()

    def _read_stdout(self) -> None:
        if not self.proc.stdout:
            return
        for line in self.proc.stdout:
            if line.strip():
                self._lines.put(line)
        self._lines.put("")

    def _read_stderr(self) -> None:
        if not self.proc.stderr:
            return
        for line in self.proc.stderr:
            self._stderr.append(line.rstrip())
            if len(self._stderr) > 80:
                self._stderr.pop(0)

    def _send(self, payload: dict[str, Any]) -> None:
        if not self.proc.stdin:
            raise McpError("MCP stdin недоступен")
        self.proc.stdin.write(json.dumps(payload, ensure_ascii=False) + "\n")
        self.proc.stdin.flush()

    def request(self, method: str, params: dict[str, Any] | None = None) -> Any:
        self._counter += 1
        request_id = self._counter
        self._send(
            {
                "jsonrpc": "2.0",
                "id": request_id,
                "method": method,
                "params": params or {},
            }
        )
        deadline = time.monotonic() + self.timeout
        while time.monotonic() < deadline:
            remaining = max(0.1, deadline - time.monotonic())
            try:
                line = self._lines.get(timeout=remaining)
            except queue.Empty as exc:
                raise McpError("MCP-сервер не ответил вовремя") from exc
            if not line:
                raise McpError(
                    "MCP-сервер завершился"
                    + (f": {self._stderr[-1]}" if self._stderr else "")
                )
            try:
                message = json.loads(line)
            except ValueError:
                continue
            if not isinstance(message, dict):
                continue
            if message.get("id") != request_id:
                continue
            if "error" in message:
                error = message.get("error")
                if isinstance(error, dict):
                    raise McpError(str(error.get("message") or error))
                raise McpError(str(error))
            return message.get("result")
        raise McpError("MCP-сервер не ответил вовремя")

    def notify(self, method: str, params: dict[str, Any] | None = None) -> None:
        self._send({"jsonrpc": "2.0", "method": method, "params": params or {}})

    def close(self) -> None:
        try:
            if self.proc.stdin:
                self.proc.stdin.close()
        except OSError:
            pass
        try:
            self.proc.terminate()
            self.proc.wait(timeout=3)
        except (OSError, subprocess.TimeoutExpired):
            try:
                self.proc.kill()
            except OSError:
                pass


def _handshake(row: dict[str, Any]) -> tuple[StdioSession, dict[str, Any], list[dict[str, Any]]]:
    timeout = max(5, min(300, int(row.get("timeout") or 30)))
    session = StdioSession(
        _expand(str(row.get("command") or "")),
        [_expand(str(item)) for item in row.get("args") or []],
        _launch_env(row),
        timeout,
    )
    try:
        result = session.request(
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "Kova Hub", "version": __version__},
            },
        )
        session.notify("notifications/initialized")
        tools_result = session.request("tools/list", {})
        tools = tools_result.get("tools") if isinstance(tools_result, dict) else []
        if not isinstance(tools, list):
            tools = []
        normalized = []
        for tool in tools:
            if not isinstance(tool, dict) or not tool.get("name"):
                continue
            normalized.append(
                {
                    "name": str(tool.get("name")),
                    "description": str(tool.get("description") or ""),
                    "inputSchema": tool.get("inputSchema") or {},
                }
            )
        return session, result if isinstance(result, dict) else {}, normalized
    except Exception:
        session.close()
        raise


def test_server(server_id: str) -> dict[str, Any]:
    row = get_server(server_id)
    if row is None:
        raise McpError("MCP-сервер не найден")
    data = _read()
    current = next((item for item in data["servers"] if item.get("id") == server_id), None)
    try:
        session, server, tools = _handshake(row)
        session.close()
        if current is not None:
            current["tools"] = tools
            current["server"] = server
            current["last_error"] = ""
            current["last_checked_at"] = time.strftime("%Y-%m-%dT%H:%M:%S")
            _write(data)
        return {
            "server": _server_info(current or row),
            "tools": tools,
            "protocol": server,
        }
    except Exception as exc:
        if current is not None:
            current["last_error"] = str(exc)
            current["last_checked_at"] = time.strftime("%Y-%m-%dT%H:%M:%S")
            _write(data)
        raise McpError(str(exc)) from exc


def call_tool(server_id: str, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    row = get_server(server_id)
    if row is None:
        raise McpError("MCP-сервер не найден")
    session, _server, _tools = _handshake(row)
    try:
        result = session.request(
            "tools/call",
            {"name": tool_name, "arguments": arguments},
        )
        return result if isinstance(result, dict) else {"content": result}
    finally:
        session.close()
