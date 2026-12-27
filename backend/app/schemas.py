# backend/app/schemas.py  (Person 2)
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from app.config import LANGUAGES
from app.errors import AppError


def check_language(value: str) -> str:
    code = value.strip().lower().split("-")[0]
    code = "or" if code == "od" else code
    if code not in LANGUAGES:
        raise AppError("unsupported_language",
                       "Supported languages: " + ", ".join(LANGUAGES), 422)
    return code


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    language: str = "en"
    session_id: str = Field(default="anonymous", max_length=100)
    # "explain_document": the message is text read from an uploaded file
    task: Literal["question", "explain_document"] = "question"

    @field_validator("message")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("message is empty")
        return value


class Guidance(BaseModel):
    documents: list[str]
    steps: list[str]


class ChatResponse(BaseModel):
    success: bool
    response: str
    language: str
    intent: str | None = None
    guidance: Guidance | None = None
    sources: list[Any] = []
    verified: bool
    notices: list[str] = []
    provider: str = ""  # "guidance" means the reply is the prepared text, not AI


class VoiceResponse(ChatResponse):
    transcript: str
    audio_base64: str | None = None
    audio_mime_type: str | None = None
