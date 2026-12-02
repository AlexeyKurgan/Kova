from pathlib import Path

from fastapi.testclient import TestClient

from kova_core import code_graph
from kova_core.api.server import create_app


def make_graph(root: Path) -> None:
    files = {
        "src/components/Button.tsx": (
            "import './Button.css';\n"
            "export default function Button() { return <button>Ok</button>; }\n"
        ),
        "src/components/Card.tsx": (
            "import Button from './Button';\n"
            "export function Card() { return <div><Button /></div>; }\n"
        ),
        "src/features/cart/Cart.tsx": (
            "import { Card } from '../../components/Card';\n"
            "import { Login } from '../auth/Login';\n"
            "export function Cart() { return <Card />; }\n"
        ),
        "src/features/auth/Login.tsx": (
            "import { Cart } from '../cart/Cart';\n"
            "export function Login() { return null; }\n"
        ),
        "src/legacy/Button.tsx": (
            "export default function Button() { return <button />; }\n"
        ),
    }
    for relative, text in files.items():
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")


def test_component_graph_detects_reuse_cycles_and_duplicates(tmp_path: Path) -> None:
    root = tmp_path / "web"
    root.mkdir()
    make_graph(root)
    graph = code_graph.scan_graph(root)
    assert graph["files"] == 5
    buttons = [row for row in graph["components"] if row["name"] == "Button"]
    assert len(buttons) == 2
    primary = next(row for row in buttons if row["path"] == "src/components/Button.tsx")
    assert "src/components/Card.tsx" in primary["used_by"]
    assert graph["cycles"], "expected a cart/auth cycle"
    duplicates = {row["name"]: row["paths"] for row in graph["duplicate_components"]}
    assert len(duplicates["Button"]) == 2
    node = graph["nodes"]["src/components/Card.tsx"]
    assert "src/components/Button.tsx" in node["imports"]
    assert node["component"] is True
    text = code_graph.context_text(root)
    assert "Существующие компоненты" in text
    assert "Button" in text
    assert "Циклические импорты" in text


def test_code_graph_api(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("KOVA_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("KOVA_CORE_TOKEN", raising=False)
    client = TestClient(create_app())
    game = tmp_path / "web"
    game.mkdir()
    make_graph(game)
    client.post("/project/open", json={"path": str(game)})
    graph = client.get("/code-graph").json()
    assert graph["files"] == 5
    assert graph["components"]
    node = client.get(
        "/code-graph/file",
        params={"path": "src/components/Card.tsx"},
    )
    assert node.status_code == 200
    assert "src/components/Button.tsx" in node.json()["imports"]
    missing = client.get("/code-graph/file", params={"path": "src/missing.ts"})
    assert missing.status_code == 404
