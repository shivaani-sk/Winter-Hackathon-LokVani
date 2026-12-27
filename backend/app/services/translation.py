"""Language detection and translation service built on top of SarvamAdapter."""

from app.services.sarvam import SarvamAdapter

SUPPORTED_LANGUAGES = {
    "en", "hi", "ta", "te", "bn", "mr", "kn", "ml", "gu", "pa", "or"
}


class TranslationService:
    """High-level multilingual translation and language-detection service."""

    def __init__(self, adapter: SarvamAdapter) -> None:
        self.adapter = adapter

    async def resolve_language(self, text: str, requested_language: str = "auto") -> str:
        """Return a normalized ISO language code, detecting automatically if 'auto'."""
        cleaned = (requested_language or "auto").strip().lower()
        if cleaned != "auto" and cleaned in SUPPORTED_LANGUAGES:
            return cleaned
        if cleaned != "auto":
            # Fall back to detection if an unrecognized code is supplied
            return await self.adapter.detect_language(text)
        return await self.adapter.detect_language(text)

    async def to_english(self, text: str, source_language: str) -> str:
        """Translate user input to English for unified AI reasoning."""
        if source_language == "en":
            return text
        return await self.adapter.translate(
            text=text,
            source_language=source_language,
            target_language="en",
        )

    async def from_english(self, text: str, target_language: str) -> str:
        """Translate English AI output back into the user's preferred language."""
        if target_language == "en":
            return text
        return await self.adapter.translate(
            text=text,
            source_language="en",
            target_language=target_language,
        )
