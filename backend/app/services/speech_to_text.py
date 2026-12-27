"""Speech-to-text validation and transcription service."""

from pathlib import Path

from app.core.exceptions import InvalidAudioError, PayloadTooLargeError
from app.services.sarvam import SarvamAdapter

ALLOWED_AUDIO_EXTENSIONS = {".wav", ".mp3", ".m4a", ".ogg", ".webm"}


class SpeechToTextService:
    """Validates uploaded audio and transcribes it using SarvamAdapter."""

    def __init__(self, adapter: SarvamAdapter, max_size_bytes: int) -> None:
        self.adapter = adapter
        self.max_size_bytes = max_size_bytes

    def validate_audio(self, filename: str | None, audio_bytes: bytes) -> str:
        """Validate filename extension, non-empty payload, and size limit."""
        if not filename:
            raise InvalidAudioError("Uploaded audio file must have a valid filename.")

        extension = Path(filename).suffix.lower()
        if extension not in ALLOWED_AUDIO_EXTENSIONS:
            allowed = ", ".join(sorted(ALLOWED_AUDIO_EXTENSIONS))
            raise InvalidAudioError(
                message=f"Unsupported audio format '{extension}'. Allowed formats: {allowed}.",
                details={"allowed_formats": sorted(ALLOWED_AUDIO_EXTENSIONS)},
            )

        if not audio_bytes:
            raise InvalidAudioError("Uploaded audio file is empty.")

        if len(audio_bytes) > self.max_size_bytes:
            raise PayloadTooLargeError(
                message="Uploaded audio file exceeds the maximum allowed size.",
                details={"max_bytes": self.max_size_bytes, "received_bytes": len(audio_bytes)},
            )

        return filename

    async def transcribe(
        self,
        audio_bytes: bytes,
        filename: str,
        language: str = "auto",
    ) -> tuple[str, str]:
        """Validate and transcribe audio bytes into (transcript, detected_language)."""
        clean_name = self.validate_audio(filename=filename, audio_bytes=audio_bytes)
        return await self.adapter.speech_to_text(
            audio_bytes=audio_bytes,
            filename=clean_name,
            language=language,
        )
