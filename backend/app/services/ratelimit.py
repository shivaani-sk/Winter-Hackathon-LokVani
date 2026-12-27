# backend/app/services/ratelimit.py  (Person 2)
"""In-memory limit so one visitor cannot drain the free credits."""
import time
from collections import defaultdict, deque

from fastapi import Request

from app.config import settings
from app.errors import rate_limited

_hits: dict[str, deque] = defaultdict(deque)


def _allow(key: str, limit: int, now: float) -> bool:
    queue = _hits[key]
    while queue and now - queue[0] > 60:
        queue.popleft()
    if len(queue) >= limit:
        return False
    queue.append(now)
    return True


def limit(request: Request) -> None:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    ip = forwarded or (request.client.host if request.client else "unknown")
    now = time.monotonic()
    if len(_hits) > 5000:
        _hits.clear()
    if not _allow("ip:" + ip, settings.rate_per_ip, now) or not _allow(
            "global", settings.rate_global, now):
        raise rate_limited()
