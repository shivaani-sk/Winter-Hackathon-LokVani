"""Tests for the /api/v1/assistant/voice endpoint and audio upload validation."""

import base64

from fastapi.testclient import TestClient
import pytest


def test_voice_upload_wav_success(client: TestClient) -> None:
    """Valid WAV upload should return transcript, reply, and valid base64 WAV audio."""
    fake_wav = b"RIFF\x24\x00\x00\x00WAVEfmt " + b"\x00" * 32
    response = client.post(
        "/api/v1/assistant/voice",
        files={"audio": ("ration_query.wav", fake_wav, "audio/wav")},
        data={"language": "en", "session_id": "voice-001"},
    )

    assert response.status_code == 200
    data = response.json()
    assert "ration card" in data["transcript"].lower()
    assert data["detected_language"] == "en"
    assert data["response_language"] == "en"
    assert data["audio_format"] == "wav"
    assert data["provider"] == "mock-primary"
    assert data["fallback_used"] is False
    assert data["session_id"] == "voice-001"

    decoded_audio = base64.b64decode(data["audio_base64"])
    assert decoded_audio.startswith(b"RIFF")


def test_voice_rejects_unsupported_file_extension(client: TestClient) -> None:
    """Uploading a non-audio extension (e.g. .txt) should return 400 INVALID_AUDIO_FILE."""
    response = client.post(
        "/api/v1/assistant/voice",
        files={"audio": ("notes.txt", b"not audio", "text/plain")},
    )

    assert response.status_code == 400
    data = response.json()
    assert data["error"]["code"] == "INVALID_AUDIO_FILE"


def test_voice_rejects_empty_audio_file(client: TestClient) -> None:
    """Uploading an empty audio file should return 400 INVALID_AUDIO_FILE."""
    response = client.post(
        "/api/v1/assistant/voice",
        files={"audio": ("empty.wav", b"", "audio/wav")},
    )

    assert response.status_code == 400
    data = response.json()
    assert data["error"]["code"] == "INVALID_AUDIO_FILE"


def test_voice_rejects_oversized_audio_file(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Uploading audio larger than MAX_AUDIO_SIZE_MB should return 413 PAYLOAD_TOO_LARGE."""
    monkeypatch.setenv("MAX_AUDIO_SIZE_MB", "1")
    oversized = b"\x00" * (1024 * 1024 + 10)

    response = client.post(
        "/api/v1/assistant/voice",
        files={"audio": ("large.mp3", oversized, "audio/mpeg")},
    )

    assert response.status_code == 413
    data = response.json()
    assert data["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_voice_rejects_missing_audio_field(client: TestClient) -> None:
    """Omitting the required audio file should return 422 VALIDATION_ERROR."""
    response = client.post(
        "/api/v1/assistant/voice",
        data={"language": "en"},
    )

    assert response.status_code == 422
    data = response.json()
    assert data["error"]["code"] == "VALIDATION_ERROR"
