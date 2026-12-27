"""Pydantic schemas for the /api/v1/assistant/voice endpoint."""

from pydantic import BaseModel


class VoiceResponse(BaseModel):
    """Structured voice assistant response with transcript, reply, and base64 audio."""

    transcript: str
    reply: str
    detected_language: str
    response_language: str
    audio_base64: str
    audio_format: str
    provider: str
    fallback_used: bool
    session_id: str | None = None
