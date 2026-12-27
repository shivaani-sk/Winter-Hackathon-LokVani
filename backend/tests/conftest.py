"""Shared pytest fixtures for LokVani backend tests."""

from fastapi.testclient import TestClient
import pytest

from app.main import create_app


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """Provide a FastAPI TestClient running in safe mock mode."""
    monkeypatch.setenv("AI_MODE", "mock")
    monkeypatch.setenv("SARVAM_MODE", "mock")
    app = create_app()
    return TestClient(app)
