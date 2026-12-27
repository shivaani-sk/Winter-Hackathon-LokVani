"""Tests for the /api/v1/assistant/chat endpoint."""

from fastapi.testclient import TestClient


def test_chat_english_success(client: TestClient) -> None:
    """Valid English chat request should return structured guidance from primary mock."""
    response = client.post(
        "/api/v1/assistant/chat",
        json={
            "message": "How do I update my Aadhaar address?",
            "language": "en",
            "session_id": "sess-123",
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert "myAadhaar" in data["reply"]
    assert data["detected_language"] == "en"
    assert data["response_language"] == "en"
    assert data["provider"] == "mock-primary"
    assert data["fallback_used"] is False
    assert data["session_id"] == "sess-123"
    assert data["response"] == data["reply"]
    assert data["guidance"] is None and data["verified"] is False


def test_chat_auto_detects_hindi_and_translates(client: TestClient) -> None:
    """Hindi Devanagari input with language='auto' should be detected and localized."""
    response = client.post(
        "/api/v1/assistant/chat",
        json={
            "message": "मेरा राशन कार्ड स्टेटस कैसे देखें?",
            "language": "auto",
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["detected_language"] == "hi"
    assert data["response_language"] == "hi"
    assert data["reply"].startswith("[hi]")


def test_chat_rejects_blank_message(client: TestClient) -> None:
    """Whitespace-only messages should return 422 VALIDATION_ERROR."""
    response = client.post(
        "/api/v1/assistant/chat",
        json={"message": "   ", "language": "en"},
    )

    assert response.status_code == 422
    data = response.json()
    assert data["error"]["code"] == "VALIDATION_ERROR"


def test_chat_rejects_missing_message(client: TestClient) -> None:
    """Missing required message field should return 422 VALIDATION_ERROR."""
    response = client.post(
        "/api/v1/assistant/chat",
        json={"language": "en"},
    )

    assert response.status_code == 422
    data = response.json()
    assert data["error"]["code"] == "VALIDATION_ERROR"
