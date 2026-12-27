# backend/app/config.py  (Person 2)
"""All settings come from environment variables. No keys live in code."""
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")


def _secret(name: str) -> str:
    value = os.getenv(name, "").strip()
    return "" if value.startswith("PASTE_") else value  # placeholder = not set


class Settings:
    def __init__(self) -> None:
        self.google_api_key = _secret("GOOGLE_TRANSLATE_API_KEY")
        self.sarvam_api_key = _secret("SARVAM_API_KEY")
        self.frontend_origins = [
            o.strip().rstrip("/")
            for o in (
                os.getenv("FRONTEND_ORIGINS") or os.getenv("CORS_ORIGINS")
                or "http://localhost:5173,http://127.0.0.1:5173").split(",")
            if o.strip()
        ]
        self.allow_mock = os.getenv("ALLOW_MOCK", "false").lower() == "true"
        self.google_daily_limit = int(os.getenv("GOOGLE_DAILY_CHAR_LIMIT", "16000"))
        self.google_monthly_limit = int(os.getenv("GOOGLE_MONTHLY_CHAR_LIMIT", "450000"))
        self.usage_file = os.getenv("USAGE_FILE", "usage.json")
        self.rate_per_ip = int(os.getenv("RATE_LIMIT_PER_IP", "15"))
        self.rate_global = int(os.getenv("RATE_LIMIT_GLOBAL", "60"))
        self.max_audio_bytes = 5 * 1024 * 1024
        self.llm_model = os.getenv("SARVAM_LLM_MODEL", "sarvam-105b")
        self.stt_model = os.getenv("SARVAM_STT_MODEL", "saaras:v4")
        self.tts_model = os.getenv("SARVAM_TTS_MODEL", "bulbul:v3")
        self.tts_speaker = os.getenv("SARVAM_TTS_SPEAKER", "shubh")


settings = Settings()

# App language code -> Sarvam code. Google uses the app code as it is.
LANGUAGES = {
    "en": "en-IN", "hi": "hi-IN", "ta": "ta-IN", "te": "te-IN", "kn": "kn-IN",
    "ml": "ml-IN", "mr": "mr-IN", "bn": "bn-IN", "gu": "gu-IN", "pa": "pa-IN",
    "or": "od-IN",  # Odia: Google says "or", Sarvam says "od-IN"
}
LANGUAGE_NAMES = {
    "en": "English", "hi": "Hindi", "ta": "Tamil", "te": "Telugu", "kn": "Kannada",
    "ml": "Malayalam", "mr": "Marathi", "bn": "Bengali", "gu": "Gujarati",
    "pa": "Punjabi", "or": "Odia",
}
