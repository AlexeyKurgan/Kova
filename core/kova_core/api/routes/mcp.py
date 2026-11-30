from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ...agents.mcp_client import (
    McpError,
    call_tool,
    create_server,
    delete_server,
    list_servers,
    test_server,
    update_server,
)

router = APIRouter(prefix="/mcp", tags=["mcp"])


class McpServerPayload(BaseModel):
    name: str = ""
    command: str = ""
    args: list[str] = Field(default_factory=list)
    env: dict[str, str] = Field(default_factory=dict)
    enabled: bool = True
    timeout: int = 30


class McpToolCall(BaseModel):
    arguments: dict[str, Any] = Field(default_factory=dict)


@router.get("/servers")
def get_servers() -> dict[str, Any]:
    return {"servers": list_servers()}


@router.post("/servers", status_code=201)
def add_server(payload: McpServerPayload) -> dict[str, Any]:
    try:
        return create_server(payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/servers/{server_id}")
def edit_server(server_id: str, payload: McpServerPayload) -> dict[str, Any]:
    row = update_server(server_id, payload.model_dump(exclude_unset=True))
    if row is None:
        raise HTTPException(status_code=404, detail="MCP server not found")
    return row


@router.delete("/servers/{server_id}", status_code=204)
def remove_server(server_id: str) -> None:
    if not delete_server(server_id):
        raise HTTPException(status_code=404, detail="MCP server not found")


@router.post("/servers/{server_id}/test")
def check_server(server_id: str) -> dict[str, Any]:
    try:
        return test_server(server_id)
    except McpError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/servers/{server_id}/tools/{tool_name}")
def invoke_tool(
    server_id: str,
    tool_name: str,
    payload: McpToolCall,
) -> dict[str, Any]:
    try:
        return call_tool(server_id, tool_name, payload.arguments)
    except McpError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
