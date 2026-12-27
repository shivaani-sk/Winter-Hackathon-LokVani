"""Pydantic schemas for the /api/v1/assistant/voice endpoint."""

from pydantic import BaseModel, Field

from app.schemas.chat import ChatSource, GuidanceBlock


class VoiceResponse(BaseModel):
    """Structured voice assistant response with transcript, reply, and base64 audio."""

    success: bool = True
    transcript: str
    response: str
    language: str
    intent: str | None = None
    guidance: GuidanceBlock | None = None
    sources: list[ChatSource] = Field(default_factory=list)
    verified: bool = False
    reply: str
    detected_language: str
    response_language: str
    audio_base64: str
    audio_format: str
    provider: str
    fallback_used: bool
    session_id: str | None = None
