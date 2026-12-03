import json
import sqlite3
from datetime import datetime

from kova_core import opencode_usage


def test_usage_summary_reads_opencode_sqlite(tmp_path, monkeypatch) -> None:
    path = tmp_path / "opencode.db"
    connection = sqlite3.connect(path)
    connection.execute(
        "CREATE TABLE message (id TEXT, session_id TEXT, time_created INTEGER, data TEXT)"
    )
    now = datetime.now().astimezone()
    stamp = int(now.timestamp() * 1000)
    payload = {
        "role": "assistant",
        "time": {"created": stamp},
        "model": {"providerID": "opencode", "modelID": "test-model"},
        "tokens": {"input": 100, "output": 20, "reasoning": 5, "cache": {"read": 5, "write": 0}},
        "cost": 0.01,
    }
    connection.execute(
        "INSERT INTO message VALUES (?, ?, ?, ?)",
        ("m1", "s1", stamp, json.dumps(payload)),
    )
    connection.commit()
    connection.close()
    monkeypatch.setattr(opencode_usage, "database_path", lambda: path)
    data = opencode_usage.usage_summary(now)
    assert data["available"]
    assert data["windows"]["hour"]["tokens"] == 130
    assert data["windows"]["day"]["messages"] == 1
    assert data["providers"][0]["id"] == "opencode"
    assert data["providers"][0]["models"] == ["test-model"]
