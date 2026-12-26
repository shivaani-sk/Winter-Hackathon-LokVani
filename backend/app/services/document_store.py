"""Keeps uploads in memory for a short time. Nothing is written to disk.

Works with one server process (the normal `uvicorn app.main:app`). With several
workers or servers, replace this file with shared storage.
"""
import threading
import time
import uuid

TTL_SECONDS = 15 * 60
MAX_TOTAL_BYTES = 100 * 1024 * 1024

_items: dict[str, tuple[float, bytes]] = {}
_lock = threading.Lock()


def _remove_expired() -> None:
    now = time.monotonic()
    for key in [k for k, (expires, _) in _items.items() if expires <= now]:
        del _items[key]


def save(data: bytes) -> str | None:
    """Returns a hard-to-guess id, or None when the store is full."""
    with _lock:
        _remove_expired()
        if sum(len(d) for _, d in _items.values()) + len(data) > MAX_TOTAL_BYTES:
            return None
        document_id = uuid.uuid4().hex
        _items[document_id] = (time.monotonic() + TTL_SECONDS, data)
        return document_id


def load(document_id: str) -> bytes | None:
    with _lock:
        _remove_expired()
        item = _items.get(document_id)
        return item[1] if item else None
