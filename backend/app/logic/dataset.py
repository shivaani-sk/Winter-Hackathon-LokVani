"""Loads the service dataset from data/services.json."""
import json
from functools import lru_cache
from pathlib import Path

DATA_FILE = Path(__file__).parent / "data" / "services.json"
OPTIONAL = {
    "en": "optional",
    "ta": "விருப்பத்தேர்வு",
    "te": "ఐచ్ఛికం",
    "kn": "ಐಚ್ಛಿಕ",
    "ml": "നിർബന്ധമില്ല",
    "hi": "वैकल्पिक",
    "bn": "ঐচ্ছিক",
}
LANGUAGES = tuple(OPTIONAL)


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


def guidance_text(service: dict, lang: str) -> dict[str, list[str]]:
    return {
        "documents": [
            d["label"][lang] if d["required"] else f"{d['label'][lang]} ({OPTIONAL[lang]})"
            for d in service["documents"]
        ],
        "steps": [step[lang] for step in service["steps"]],
    }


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
            # Lets the website redraw earlier answers when the language changes.
            "intro": s["intro"][lang],
            "guidance": guidance_text(s, lang),
            "document_labels": {d["id"]: d["label"][lang] for d in s["documents"]},
        }
        for s in _services().values()
    ]
