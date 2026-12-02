from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from ... import code_graph
from ..deps import require_hub

router = APIRouter(prefix="/code-graph", tags=["code-graph"])


@router.get("")
def get_graph(hub: Path = Depends(require_hub)) -> dict[str, Any]:
    return code_graph.summary(hub.parent)


@router.get("/file")
def get_file(
    path: str = Query(...),
    hub: Path = Depends(require_hub),
) -> dict[str, Any]:
    graph = code_graph.scan_graph(hub.parent)
    node = graph["nodes"].get(path.replace("\\", "/"))
    if node is None:
        raise HTTPException(status_code=404, detail="file not found in the code graph")
    return node
