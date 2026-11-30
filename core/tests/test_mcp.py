import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from kova_core.api.server import create_app


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    return TestClient(create_app())


def write_fake_server(path: Path) -> None:
    path.write_text(
        """
import json
import sys

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    message = json.loads(line)
    method = message.get("method")
    if method == "initialize":
        result = {
            "protocolVersion": "2024-11-05",
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "Fake MCP", "version": "1.0"},
        }
    elif method == "tools/list":
        result = {
            "tools": [
                {
                    "name": "echo",
                    "description": "Echo text",
                    "inputSchema": {
                        "type": "object",
                        "properties": {"text": {"type": "string"}},
                    },
                }
            ]
        }
    elif method == "tools/call":
        arguments = message.get("params", {}).get("arguments", {})
        result = {
            "content": [{"type": "text", "text": str(arguments.get("text", ""))}]
        }
    else:
        continue
    print(json.dumps({"jsonrpc": "2.0", "id": message["id"], "result": result}), flush=True)
""",
        encoding="utf-8",
    )


def test_mcp_server_lifecycle(tmp_path: Path, monkeypatch) -> None:
    fake = tmp_path / "fake_mcp.py"
    write_fake_server(fake)
    client = make_client(tmp_path, monkeypatch)
    game = tmp_path / "game"
    game.mkdir()
    opened = client.post("/project/open", json={"path": str(game), "engine": "generic"})
    assert opened.status_code == 200, opened.text

    created = client.post(
        "/mcp/servers",
        json={
            "name": "Fake MCP",
            "command": sys.executable,
            "args": [str(fake), "{project}"],
            "env": {"GOOGLE_API_KEY": "test-secret"},
            "timeout": 10,
        },
    )
    assert created.status_code == 201, created.text
    server = created.json()
    assert server["installed"] is True
    assert server["env_keys"] == ["GOOGLE_API_KEY"]
    config_text = (tmp_path / "data" / "mcp_servers.json").read_text(encoding="utf-8")
    assert "test-secret" not in config_text

    listed = client.get("/mcp/servers")
    assert listed.status_code == 200
    assert listed.json()["servers"][0]["id"] == server["id"]

    tested = client.post(f"/mcp/servers/{server['id']}/test")
    assert tested.status_code == 200, tested.text
    payload = tested.json()
    assert [tool["name"] for tool in payload["tools"]] == ["echo"]
    assert payload["server"]["tools"][0]["description"] == "Echo text"

    called = client.post(
        f"/mcp/servers/{server['id']}/tools/echo",
        json={"arguments": {"text": "hello"}},
    )
    assert called.status_code == 200, called.text
    assert called.json()["content"][0]["text"] == "hello"

    from kova_core.agents import tools

    specs = tools.tool_specs("workspace")
    assert "mcp_call" in specs
    assert "echo" in specs
    result = tools.run_tool(
        "mcp_call",
        {"server": server["id"], "tool": "echo", "arguments": {"text": "from agent"}},
        tmp_path,
        "workspace",
    )
    assert result["ok"] is True
    assert result["result"]["content"][0]["text"] == "from agent"

    removed = client.delete(f"/mcp/servers/{server['id']}")
    assert removed.status_code == 204
    assert client.get("/mcp/servers").json()["servers"] == []
