"""Connects Person 3's guidance to Person 2's GuidanceProvider interface."""
import re
from typing import Any

from app.services.guidance_interface import GuidanceProvider, GuidanceResult, GuidanceSource

from .guidance import get_guidance

INTENT_PATTERNS = {
    "income_certificate": re.compile(
        r"income\s+certificate|rev-?103|வருமான\S*\s*சான்|आय\s+(?:का\s+)?प्रमाण|আয়ের?\s*(?:সনদ|শংসাপত্র|সার্টিফিকেট)",
        re.IGNORECASE,
    ),
}


def detect_intent(text: str) -> str | None:
    for intent, pattern in INTENT_PATTERNS.items():
        if pattern.search(text):
            return intent
    return None


def _context(result: dict) -> str:
    """English facts for the AI. It must not go beyond them."""
    guidance = result["guidance"]
    status = "checked by the team" if result["verified"] else "not yet confirmed; tell the user to confirm at the centre"
    return "\n".join(
        [result["intro"], "Documents:", *(f"- {d}" for d in guidance["documents"]),
         "Steps:", *(f"- {s}" for s in guidance["steps"]), f"Status: {status}."]
    )


class ServiceGuidanceProvider(GuidanceProvider):
    async def lookup(
        self, query: str, language: str = "en", metadata: dict[str, Any] | None = None
    ) -> GuidanceResult:
        intent = detect_intent(query)
        if intent is None:
            return GuidanceResult()
        result = get_guidance(intent, language)
        return GuidanceResult(
            context_text=_context(get_guidance(intent, "en")),
            sources=[
                GuidanceSource(title=s["title"], category="certificate", verified=result["verified"], url=s["url"])
                for s in result["sources"]
            ],
            intent=intent,
            intro=result["intro"],
            language=result["language"],
            guidance=result["guidance"],
            verified=result["verified"],
        )
