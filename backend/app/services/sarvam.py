# backend/app/services/sarvam.py  (Person 2)
"""Sarvam AI: chat model, speech-to-text, text-to-speech."""
import re

import httpx

from app.config import LANGUAGES, settings
from app.errors import (AppError, Breaker, credits_exhausted, not_configured,
                        rate_limited, upstream)
from app.services import http

BASE = "https://api.sarvam.ai"
breaker = Breaker()


async def _post(path: str, **kwargs) -> dict:
    if not settings.sarvam_api_key:
        raise not_configured("Sarvam AI")
    if breaker.is_open:
        raise credits_exhausted("AI and voice")
    try:
        async with http.client() as client:
            response = await client.post(
                BASE + path,
                headers={"api-subscription-key": settings.sarvam_api_key}, **kwargs)
        if response.status_code == 200:
            return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise upstream("Sarvam AI") from exc

    if response.status_code == 402 or "insufficient_quota" in response.text:
        breaker.trip(900)  # try again in 15 minutes, in case credits were added
        raise credits_exhausted("AI and voice")
    if response.status_code == 429:
        raise rate_limited()
    if response.status_code in (401, 403):
        raise not_configured("Sarvam AI")
    if path == "/speech-to-text" and response.status_code in (400, 422):
        raise AppError("invalid_audio",
                       "The audio could not be read. Record up to 30 seconds and try again.", 422)
    raise upstream("Sarvam AI")


async def chat(messages: list[dict]) -> str:
    data = await _post("/v2/chat/completions", json={
        "model": settings.llm_model, "messages": messages, "temperature": 0.2,
        "max_tokens": 2048, "reasoning_effort": "low"})
    try:
        content = data["choices"][0]["message"]["content"] or ""
    except (KeyError, IndexError, TypeError):
        content = ""
    content = re.sub(r"<think>.*?</think>", "", content, flags=re.S).strip()
    if not content:
        raise upstream("Sarvam AI")
    return content


async def transcribe(audio: bytes, filename: str, content_type: str, language: str) -> str:
    data = await _post(
        "/speech-to-text",
        files={"file": (filename, audio, content_type)},
        data={"model": settings.stt_model, "mode": "transcribe",
              "language_code": LANGUAGES[language]})
    transcript = (data.get("transcript") or "").strip()
    if not transcript:
        raise AppError("no_speech", "No speech was heard. Please record again.", 422)
    return transcript


def _clip(text: str, limit: int = 2400) -> str:
    """Text-to-speech accepts 2,500 characters; cut at a sentence end."""
    if len(text) <= limit:
        return text
    cut = text[:limit]
    end = max(cut.rfind(mark) for mark in (". ", "? ", "! ", "। ", "\n"))
    return cut[: end + 1] if end > 0 else cut


async def speak(text: str, language: str) -> str:
    """Returns base64 MP3."""
    data = await _post("/text-to-speech", json={
        "text": _clip(text), "language_code": LANGUAGES[language],
        "model": settings.tts_model, "speaker": settings.tts_speaker,
        "output_audio_codec": "mp3"})
    try:
        return data["audios"][0]
    except (KeyError, IndexError, TypeError) as exc:
        raise upstream("Sarvam AI") from exc
