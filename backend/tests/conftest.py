"""Every test runs without keys or network, even if a real .env exists."""
import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.services import http, ratelimit, sarvam, translator


@pytest.fixture(autouse=True)
def safe_settings(tmp_path, monkeypatch):
    def refuse(request):
        raise httpx.ConnectError("tests must not use the network")

    monkeypatch.setattr(http, "transport", httpx.MockTransport(refuse))
    monkeypatch.setattr(settings, "usage_file", str(tmp_path / "usage.json"))
    monkeypatch.setattr(settings, "google_api_key", "")
    monkeypatch.setattr(settings, "sarvam_api_key", "")
    monkeypatch.setattr(settings, "allow_mock", True)
    translator.breaker.reset()
    sarvam.breaker.reset()
    translator._cache.clear()
    ratelimit._hits.clear()


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)
