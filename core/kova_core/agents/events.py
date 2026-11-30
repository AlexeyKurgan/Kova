"""Process-local pub/sub for live AI run updates.

The runner updates run records from worker threads inside the Core process.
SSE subscribers listen here; they re-read the full run record when notified,
so a missed notification never loses state.
"""
from __future__ import annotations

import queue
import threading
import time

SUBSCRIBERS: dict[str, set[queue.Queue[str]]] = {}
LAST_PUBLISH: dict[str, float] = {}
LOCK = threading.Lock()
OUTPUT_INTERVAL = 0.25


def subscribe(run_id: str) -> queue.Queue[str]:
    subscriber: queue.Queue[str] = queue.Queue(maxsize=100)
    with LOCK:
        SUBSCRIBERS.setdefault(run_id, set()).add(subscriber)
    return subscriber


def unsubscribe(run_id: str, subscriber: queue.Queue[str]) -> None:
    with LOCK:
        subscribers = SUBSCRIBERS.get(run_id)
        if subscribers is not None:
            subscribers.discard(subscriber)
            if not subscribers:
                SUBSCRIBERS.pop(run_id, None)
                LAST_PUBLISH.pop(run_id, None)


def publish(run_id: str, immediate: bool = False) -> None:
    """Wake SSE subscribers.

    Output-only updates are coalesced to at most 4 per second. Status,
    approval, file changes and completion updates are sent immediately.
    """
    now = time.monotonic()
    with LOCK:
        previous = LAST_PUBLISH.get(run_id, 0.0)
        if not immediate and now - previous < OUTPUT_INTERVAL:
            return
        LAST_PUBLISH[run_id] = now
        subscribers = list(SUBSCRIBERS.get(run_id, ()))
    for subscriber in subscribers:
        try:
            subscriber.put_nowait(run_id)
        except queue.Full:
            # A slow client will catch up from the next full snapshot.
            pass
