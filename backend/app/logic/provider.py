"""Finds Person 3's guidance for a question. Used by services/assistant.py."""
import re
import unicodedata

from .guidance import get_guidance

INTENT_PATTERNS = {
    "income_certificate": re.compile(
        r"income\s+certificate|rev-?103|வருமான\S*\s*சான்|आय\s+(?:का\s+)?प्रमाण|আয়ের?\s*(?:সনদ|শংসাপত্র|সার্টিফিকেট)"
        r"|ఆదాయ\S*\s*(?:ధృవీకరణ|ధ్రువీకరణ|సర్టిఫికె)|ಆದಾಯ\S*\s*(?:ಪ್ರಮಾಣ|ಸರ್ಟಿಫಿಕೇ)|വരുമാന\S*\s*സർട്ടിഫിക്ക",
        re.IGNORECASE,
    ),
}

# A question is about application status when it has a word from each pattern.
_APPLICATION = re.compile(r"appl(?:y|ied|ication)|விண்ணப்ப|దరఖాస్తు|ಅರ್ಜಿ|അപേക്ഷ|आवेदन|আবেদন", re.IGNORECASE)
_STATUS = re.compile(r"status|track|நிலை|స్థితి|ಸ್ಥಿತಿ|നില|स्थिति|অবস্থা", re.IGNORECASE)
STATUS_SOURCE = {
    "title": "Tamil Nadu e-District: revenue certificate application status",
    "url": "https://edistricts.tn.gov.in/revenue/status.html",
}


def detect_intent(text: str) -> str | None:
    # The same Bengali letter can be typed as one character or two.
    text = unicodedata.normalize("NFC", text)
    for intent, pattern in INTENT_PATTERNS.items():
        if pattern.search(text):
            return intent
    return None


def is_status_question(text: str) -> bool:
    return bool(_APPLICATION.search(text) and _STATUS.search(text))


def _facts(result: dict) -> str:
    """English facts for the AI. It must not go beyond them."""
    guidance = result["guidance"]
    status = (
        "checked by the team"
        if result["verified"]
        else "draft, so tell the user to confirm the details at the e-Sevai centre"
    )
    return "\n".join(
        [result["intro"], "Documents:", *(f"- {d}" for d in guidance["documents"]),
         "Steps:", *(f"- {s}" for s in guidance["steps"]), f"These facts are {status}."]
    )


def find_guidance(text: str, language: str) -> dict:
    """`facts` is for the AI; the other fields go to the website as they are."""
    intent = detect_intent(text)
    if intent:
        result = get_guidance(intent, language)
        facts = _facts(get_guidance(intent, "en"))
    else:
        result, facts = get_guidance("", language), ""

    sources = result["sources"]
    if is_status_question(text) and not intent:
        sources = [STATUS_SOURCE]
        facts = (
            f"Application status page: {STATUS_SOURCE['url']}\n"
            "It is only for Tamil Nadu revenue certificates, such as the income certificate. "
            "The user needs their application number."
        )
    return {
        "intent": intent,
        "intro": result["intro"],
        "guidance": result["guidance"],
        "sources": sources,
        "verified": result["verified"],
        "facts": facts,
    }
