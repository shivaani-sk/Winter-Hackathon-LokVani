"""Application configuration loaded from environment variables."""

from dataclasses import dataclass
import os
from pathlib import Path

from dotenv import load_dotenv

# Load .env from backend/ if present (safe no-op if missing, e.g. on Render)
_BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(_BACKEND_DIR / ".env")


@dataclass(frozen=True)
class Settings:
    """Typed application settings read from environment variables."""

    app_name: str
    app_version: str
    environment: str
    log_level: str

    host: str
    port: int
    cors_origins: str

    ai_mode: str

    primary_ai_provider: str
    primary_ai_api_key: str
    primary_ai_base_url: str
    primary_ai_model: str
    primary_ai_timeout_seconds: float

    backup_ai_provider: str
    backup_ai_api_key: str
    backup_ai_base_url: str
    backup_ai_model: str
    backup_ai_timeout_seconds: float

    sarvam_mode: str
    sarvam_api_key: str
    sarvam_base_url: str
    sarvam_timeout_seconds: float

    max_audio_size_mb: int

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        origins = [item.strip() for item in self.cors_origins.split(",") if item.strip()]
        return origins or ["*"]

    @property
    def max_audio_size_bytes(self) -> int:
        """Return the maximum allowed audio upload size in bytes."""
        return self.max_audio_size_mb * 1024 * 1024


def get_settings() -> Settings:
    """Build a Settings instance from the current environment."""
    return Settings(
        app_name=os.getenv("APP_NAME", "LokVani Backend"),
        app_version=os.getenv("APP_VERSION", "1.0.0"),
        environment=os.getenv("ENVIRONMENT", "development"),
        log_level=os.getenv("LOG_LEVEL", "INFO"),
        host=os.getenv("HOST", "0.0.0.0"),
        port=int(os.getenv("PORT", "8000")),
        cors_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:5173"),
        ai_mode=os.getenv("AI_MODE", "mock").strip().lower(),
        primary_ai_provider=os.getenv("PRIMARY_AI_PROVIDER", "mock-primary").strip(),
        primary_ai_api_key=os.getenv("PRIMARY_AI_API_KEY", "").strip(),
        primary_ai_base_url=os.getenv("PRIMARY_AI_BASE_URL", "").strip(),
        primary_ai_model=os.getenv("PRIMARY_AI_MODEL", "").strip(),
        primary_ai_timeout_seconds=float(os.getenv("PRIMARY_AI_TIMEOUT_SECONDS", "10.0")),
        backup_ai_provider=os.getenv("BACKUP_AI_PROVIDER", "mock-backup").strip(),
        backup_ai_api_key=os.getenv("BACKUP_AI_API_KEY", "").strip(),
        backup_ai_base_url=os.getenv("BACKUP_AI_BASE_URL", "").strip(),
        backup_ai_model=os.getenv("BACKUP_AI_MODEL", "").strip(),
        backup_ai_timeout_seconds=float(os.getenv("BACKUP_AI_TIMEOUT_SECONDS", "10.0")),
        sarvam_mode=os.getenv("SARVAM_MODE", "mock").strip().lower(),
        sarvam_api_key=os.getenv("SARVAM_API_KEY", "").strip(),
        sarvam_base_url=os.getenv("SARVAM_BASE_URL", "https://api.sarvam.ai").strip(),
        sarvam_timeout_seconds=float(os.getenv("SARVAM_TIMEOUT_SECONDS", "15.0")),
        max_audio_size_mb=int(os.getenv("MAX_AUDIO_SIZE_MB", "10")),
    )
