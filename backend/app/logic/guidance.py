"""Turns a detected intent into the guidance part of the chat response."""
from .dataset import get_service, is_verified, pick_language

OPTIONAL = {"en": "optional", "ta": "விருப்பத்தேர்வு"}


def get_guidance(intent: str, language: str = "en") -> dict:
    """Return intro, guidance, sources, verified and language for one intent.

    `language` in the result is the language of the text. If it differs from
    what the user asked for, the caller should translate the text.
    `guidance` is None when the intent is not a supported service.
    """
    lang = pick_language(language)
    service = get_service(intent)
    if service is None:
        return {"intro": "", "guidance": None, "sources": [], "verified": False, "language": lang}

    documents = [
        d["label"][lang] if d["required"] else f"{d['label'][lang]} ({OPTIONAL[lang]})"
        for d in service["documents"]
    ]
    return {
        "intro": service["intro"][lang],
        "guidance": {"documents": documents, "steps": [s[lang] for s in service["steps"]]},
        "sources": [dict(s) for s in service["sources"]],
        "verified": is_verified(service),
        "language": lang,
    }
