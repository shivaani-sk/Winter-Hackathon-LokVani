"""Pydantic schemas for the /api/v1/assistant/chat endpoint."""

from typing import Any

from pydantic import BaseModel, Field, field_validator


class ChatSource(BaseModel):
    """Reference to a verified public-service source."""

    title: str
    category: str
    verified: bool = True


class ChatRequest(BaseModel):
    """Incoming chat request payload."""

    message: str = Field(
        ...,
        min_length=1,
        max_length=4000,
        description="User question or public-service query.",
    )
    language: str = Field(
        default="auto",
        max_length=10,
        description="ISO 639-1 language code or 'auto' for automatic detection.",
    )
    session_id: str | None = Field(
        default=None,
        max_length=128,
        description="Optional client session identifier.",
    )
    context: dict[str, Any] = Field(
        default_factory=dict,
        description="Optional metadata such as user state or service category.",
    )

    @field_validator("message")
    @classmethod
    def message_must_not_be_blank(cls, value: str) -> str:
        """Ensure message contains non-whitespace characters."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be empty or whitespace only.")
        return cleaned

    @field_validator("language")
    @classmethod
    def normalize_language(cls, value: str) -> str:
        """Normalize language code to lowercase."""
        cleaned = value.strip().lower()
        return cleaned or "auto"


class ChatResponse(BaseModel):
    """Structured chat response returned to the client."""

    reply: str
    detected_language: str
    response_language: str
    provider: str
    fallback_used: bool
    sources: list[ChatSource] = Field(default_factory=list)
    session_id: str | None = None
