"""Tests for the FastAPI health check endpoint."""

from fastapi.testclient import TestClient


def test_health_check_returns_ok(client: TestClient) -> None:
    """GET /health should return 200 OK with expected service metadata."""
    response = client.get("/health")

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "lokvani-backend"
    assert data["mode"] == "mock"
    assert "version" in data
