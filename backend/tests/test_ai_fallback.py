"""Tests for AI router fallback, error handling, and missing credentials."""

from fastapi.testclient import TestClient
import pytest

from app.core.exceptions import (
    ProviderRateLimitError,
    ProviderServerError,
    ProviderTimeoutError,
)
from app.services.ai_provider import AIProvider, AIProviderResponse, MockBackupAIProvider


class _FailingProvider(AIProvider):
    """Test helper provider that always raises a configured exception."""

    def __init__(self, provider_name: str, exc: Exception) -> None:
        self._name = provider_name
        self._exc = exc
        self.calls = 0

    @property
    def name(self) -> str:
        return self._name

    async def generate(
        self,
        prompt: str,
        system_prompt: str = "",
        context: str = "",
    ) -> AIProviderResponse:
        self.calls += 1
        raise self._exc


def test_primary_success_does_not_use_backup(client: TestClient) -> None:
    """When primary succeeds, fallback_used must be False."""
    response = client.post(
        "/api/v1/assistant/chat",
        json={"message": "How do I apply for a PAN card?", "language": "en"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["provider"] == "mock-primary"
    assert data["fallback_used"] is False


@pytest.mark.parametrize(
    "exc",
    [
        ProviderTimeoutError("primary-test", 10.0),
        ProviderRateLimitError("primary-test"),
        ProviderServerError("primary-test", 503),
    ],
)
def test_primary_retryable_failure_falls_back_to_backup(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    exc: Exception,
) -> None:
    """Retryable primary failures (timeout, 429, 5xx) should fall back to backup."""
    failing_primary = _FailingProvider("primary-test", exc)
    backup = MockBackupAIProvider()

    monkeypatch.setattr(
        "app.routes.chat.build_ai_providers",
        lambda _settings: (failing_primary, backup),
    )

    response = client.post(
        "/api/v1/assistant/chat",
        json={"message": "How do I check my Aadhaar status?", "language": "en"},
    )

    assert response.status_code == 200
    data = response.json()
    assert failing_primary.calls == 1
    assert data["provider"] == "mock-backup"
    assert data["fallback_used"] is True
    assert "[Backup Guidance]" in data["reply"]


def test_both_providers_failing_returns_503(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When both primary and backup fail, return controlled 503 AI_PROVIDER_UNAVAILABLE."""
    failing_primary = _FailingProvider("primary-test", ProviderTimeoutError("primary-test", 5.0))
    failing_backup = _FailingProvider("backup-test", ProviderServerError("backup-test", 502))

    monkeypatch.setattr(
        "app.routes.chat.build_ai_providers",
        lambda _settings: (failing_primary, failing_backup),
    )

    response = client.post(
        "/api/v1/assistant/chat",
        json={"message": "How do I apply for a ration card?", "language": "en"},
    )

    assert response.status_code == 503
    data = response.json()
    assert data["error"]["code"] == "AI_PROVIDER_UNAVAILABLE"
    assert failing_primary.calls == 1
    assert failing_backup.calls == 1


def test_missing_live_ai_credentials_returns_500_without_leaking(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Live AI mode without credentials must fail cleanly without retrying or leaking keys."""
    monkeypatch.setenv("AI_MODE", "live")
    monkeypatch.setenv("PRIMARY_AI_API_KEY", "")
    monkeypatch.setenv("PRIMARY_AI_BASE_URL", "")
    monkeypatch.setenv("PRIMARY_AI_MODEL", "")

    response = client.post(
        "/api/v1/assistant/chat",
        json={"message": "How do I apply for a passport?", "language": "en"},
    )

    assert response.status_code == 500
    data = response.json()
    assert data["error"]["code"] == "CONFIGURATION_ERROR"
    assert "api_key" not in data["error"]["message"].lower()


def test_missing_live_sarvam_credentials_returns_500(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Live Sarvam mode without SARVAM_API_KEY must return CONFIGURATION_ERROR."""
    monkeypatch.setenv("SARVAM_MODE", "live")
    monkeypatch.setenv("SARVAM_API_KEY", "")

    response = client.post(
        "/api/v1/assistant/chat",
        json={"message": "Hello", "language": "auto"},
    )

    assert response.status_code == 500
    data = response.json()
    assert data["error"]["code"] == "CONFIGURATION_ERROR"
