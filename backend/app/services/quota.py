# backend/app/services/quota.py  (Person 2)
"""Counts characters sent to Google and refuses calls past the free limit.

This is a best-effort guard: Render's free disk is wiped on restart, redeploy
and spin-down, which resets the count. The hard limit must ALSO be set in
Google Cloud Console (see PERSON2_SETUP.md).
"""
import json
import threading
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from app.config import settings

_lock = threading.Lock()


def _load() -> dict:
    now = datetime.now(ZoneInfo("America/Los_Angeles"))  # Google quotas use Pacific time
    day, month = now.strftime("%Y-%m-%d"), now.strftime("%Y-%m")
    try:
        data = json.loads(Path(settings.usage_file).read_text())
    except (OSError, ValueError):
        data = {}
    if data.get("month") != month:
        data.update(month=month, month_chars=0)
    if data.get("day") != day:
        data.update(day=day, day_chars=0)
    return data


def _save(data: dict) -> None:
    try:
        Path(settings.usage_file).write_text(json.dumps(data))
    except OSError:
        pass


def reserve(chars: int) -> bool:
    with _lock:
        data = _load()
        if (data["day_chars"] + chars > settings.google_daily_limit
                or data["month_chars"] + chars > settings.google_monthly_limit):
            return False
        data["day_chars"] += chars
        data["month_chars"] += chars
        _save(data)
        return True


def refund(chars: int) -> None:
    with _lock:
        data = _load()
        data["day_chars"] = max(0, data["day_chars"] - chars)
        data["month_chars"] = max(0, data["month_chars"] - chars)
        _save(data)


def usage() -> dict:
    with _lock:
        data = _load()
    return {"today": data["day_chars"], "daily_limit": settings.google_daily_limit,
            "this_month": data["month_chars"], "monthly_limit": settings.google_monthly_limit}
