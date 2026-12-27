"""Text-to-speech synthesis service."""

import base64

from app.services.sarvam import SarvamAdapter


class TextToSpeechService:
    """Synthesizes text responses into base64-encoded audio."""

    def __init__(self, adapter: SarvamAdapter) -> None:
        self.adapter = adapter

    async def synthesize_base64(self, text: str, language: str = "en") -> tuple[str, str]:
        """Generate (audio_base64, audio_format) for the given text."""
        audio_bytes, audio_format = await self.adapter.text_to_speech(
            text=text,
            language=language,
        )
        encoded = base64.b64encode(audio_bytes).decode("ascii")
        return encoded, audio_format
