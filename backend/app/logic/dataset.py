"""Loads the service dataset from data/services.json."""
import json
from functools import lru_cache
from pathlib import Path

DATA_FILE = Path(__file__).parent / "data" / "services.json"
LANGUAGES = ("en", "ta")


@lru_cache(maxsize=1)
def _services() -> dict[str, dict]:
    data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    return {service["id"]: service for service in data["services"]}


def pick_language(language: str | None) -> str:
    """'ta-IN' -> 'ta'. Languages we have no text for fall back to English."""
    code = (language or "en").lower().split("-")[0]
    return code if code in LANGUAGES else "en"


def is_verified(service: dict) -> bool:
    """True only after a teammate has checked the sources and signed the entry."""
    review = service["review"]
    return bool(review["checked_by"] and review["checked_on"] and service["sources"])


def get_service(service_id: str) -> dict | None:
    return _services().get(service_id)


def list_services(language: str = "en") -> list[dict]:
    lang = pick_language(language)
    return [
        {
            "id": s["id"],
            "name": s["name"][lang],
            "department": s["department"][lang],
            "state": s["state"],
            "service_code": s["service_code"],
            "verified": is_verified(s),
        }
        for s in _services().values()
    ]
