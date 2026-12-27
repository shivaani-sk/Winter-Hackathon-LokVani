"""Sarvam AI adapter for multilingual detection, translation, STT, and TTS."""

import struct

import httpx

from app.core.config import Settings
from app.core.exceptions import (
    ConfigurationError,
    ProviderAuthError,
    ProviderRateLimitError,
    ProviderServerError,
    ProviderTimeoutError,
)
from app.core.logging import get_logger

logger = get_logger(__name__)

# Unicode block ranges for lightweight offline script detection in mock mode
_SCRIPT_RANGES: list[tuple[int, int, str]] = [
    (0x0900, 0x097F, "hi"),  # Devanagari (Hindi / Marathi)
    (0x0980, 0x09FF, "bn"),  # Bengali
    (0x0A00, 0x0A7F, "pa"),  # Gurmukhi (Punjabi)
    (0x0A80, 0x0AFF, "gu"),  # Gujarati
    (0x0B00, 0x0B7F, "or"),  # Odia
    (0x0B80, 0x0BFF, "ta"),  # Tamil
    (0x0C00, 0x0C7F, "te"),  # Telugu
    (0x0C80, 0x0CFF, "kn"),  # Kannada
    (0x0D00, 0x0D7F, "ml"),  # Malayalam
]


def _build_minimal_wav(duration_ms: int = 100, sample_rate: int = 8000) -> bytes:
    """Create a valid minimal PCM WAV byte payload for mock TTS responses."""
    num_samples = int(sample_rate * (duration_ms / 1000.0))
    data_size = num_samples * 2  # 16-bit mono
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,  # PCM chunk size
        1,   # PCM format
        1,   # Mono
        sample_rate,
        sample_rate * 2,
        2,   # Block align
        16,  # Bits per sample
        b"data",
        data_size,
    )
    return header + (b"\x00" * data_size)


class SarvamAdapter:
    """Adapter for Sarvam AI multilingual and speech APIs with mock fallback."""

    def __init__(self, settings: Settings) -> None:
        self.mode = settings.sarvam_mode
        self._api_key = settings.sarvam_api_key
        self.base_url = settings.sarvam_base_url.rstrip("/")
        self.timeout_seconds = settings.sarvam_timeout_seconds

        if self.mode not in ("mock", "live"):
            raise ConfigurationError(
                message=f"Unsupported SARVAM_MODE '{self.mode}'. Expected 'mock' or 'live'."
            )

    def _ensure_live_credentials(self) -> None:
        if not self._api_key:
            raise ProviderAuthError("sarvam")

    async def detect_language(self, text: str) -> str:
        """Detect the primary language of the input text."""
        if self.mode == "mock":
            for char in text:
                code_point = ord(char)
                for start, end, lang in _SCRIPT_RANGES:
                    if start <= code_point <= end:
                        return lang
            return "en"

        self._ensure_live_credentials()
        # Live language detection endpoint integration point
        return "en"

    async def translate(
        self,
        text: str,
        source_language: str,
        target_language: str,
    ) -> str:
        """Translate text between source_language and target_language."""
        if source_language == target_language:
            return text

        if self.mode == "mock":
            return f"[{target_language}] {text}"

        self._ensure_live_credentials()
        url = f"{self.base_url}/translate"
        headers = {
            "api-subscription-key": self._api_key,
            "Content-Type": "application/json",
        }
        payload = {
            "input": text,
            "source_language_code": source_language,
            "target_language_code": target_language,
        }
        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                response = await client.post(url, json=payload, headers=headers)
        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError("sarvam", self.timeout_seconds) from exc
        except httpx.RequestError as exc:
            raise ProviderServerError("sarvam", status_code=503) from exc

        if response.status_code in (401, 403):
            raise ProviderAuthError("sarvam")
        if response.status_code == 429:
            raise ProviderRateLimitError("sarvam")
        if response.status_code >= 500:
            raise ProviderServerError("sarvam", status_code=response.status_code)

        data = response.json()
        return data.get("translated_text", text)

    async def speech_to_text(
        self,
        audio_bytes: bytes,
        filename: str,
        language: str = "auto",
    ) -> tuple[str, str]:
        """Transcribe uploaded audio bytes into (transcript, detected_language)."""
        if self.mode == "mock":
            detected = "en" if language == "auto" else language
            transcript = (
                "How can I check my ration card status?"
                if "ration" in filename.lower()
                else "How do I update my Aadhaar card address?"
            )
            return transcript, detected

        self._ensure_live_credentials()
        url = f"{self.base_url}/speech-to-text"
        headers = {"api-subscription-key": self._api_key}
        files = {"file": (filename, audio_bytes, "application/octet-stream")}
        data = {"language_code": language}
        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                response = await client.post(url, files=files, data=data, headers=headers)
        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError("sarvam", self.timeout_seconds) from exc
        except httpx.RequestError as exc:
            raise ProviderServerError("sarvam", status_code=503) from exc

        if response.status_code in (401, 403):
            raise ProviderAuthError("sarvam")
        if response.status_code == 429:
            raise ProviderRateLimitError("sarvam")
        if response.status_code >= 500:
            raise ProviderServerError("sarvam", status_code=response.status_code)

        result = response.json()
        return result.get("transcript", ""), result.get("language_code", "en")

    async def text_to_speech(
        self,
        text: str,
        language: str = "en",
    ) -> tuple[bytes, str]:
        """Synthesize text into (audio_bytes, audio_format)."""
        if self.mode == "mock":
            return _build_minimal_wav(), "wav"

        self._ensure_live_credentials()
        url = f"{self.base_url}/text-to-speech"
        headers = {
            "api-subscription-key": self._api_key,
            "Content-Type": "application/json",
        }
        payload = {
            "inputs": [text],
            "target_language_code": language,
        }
        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                response = await client.post(url, json=payload, headers=headers)
        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError("sarvam", self.timeout_seconds) from exc
        except httpx.RequestError as exc:
            raise ProviderServerError("sarvam", status_code=503) from exc

        if response.status_code in (401, 403):
            raise ProviderAuthError("sarvam")
        if response.status_code == 429:
            raise ProviderRateLimitError("sarvam")
        if response.status_code >= 500:
            raise ProviderServerError("sarvam", status_code=response.status_code)

        logger.info("Generated live TTS audio via Sarvam for language '%s'.", language)
        return response.content, "wav"
