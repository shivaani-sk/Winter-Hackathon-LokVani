# backend/tests/test_api.py  (Person 2) - no real keys or network needed
import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.services import http

client = TestClient(app)
CHAT = "/api/v1/assistant/chat"
VOICE = "/api/v1/assistant/voice"


@pytest.fixture(autouse=True)
def live(safe_settings, monkeypatch):
    monkeypatch.setattr(settings, "google_api_key", "g")
    monkeypatch.setattr(settings, "sarvam_api_key", "s")
    monkeypatch.setattr(settings, "allow_mock", False)
    monkeypatch.setattr(settings, "google_daily_limit", 16000)


def fake(google=200, llm=200, tts=200):
    calls = []

    def handler(request):
        calls.append(request.url.path)
        path = request.url.path
        if "translate" in path:
            if google != 200:
                return httpx.Response(google, json={"error": {
                    "message": "Daily Limit Exceeded", "errors": [{"reason": "dailyLimitExceeded"}]}})
            import json
            texts = json.loads(request.content)["q"]
            return httpx.Response(200, json={"data": {"translations": [
                {"translatedText": "T:" + t} for t in texts]}})
        if path == "/speech-to-text":
            return httpx.Response(200, json={"transcript": "hello"})
        if path == "/text-to-speech":
            return httpx.Response(tts, json={"audios": ["QUJD"]})
        if llm != 200:
            return httpx.Response(llm, json={"error": {"code": "insufficient_quota_error"}})
        return httpx.Response(200, json={"choices": [{"message": {"content": "answer"}}]})

    http.transport = httpx.MockTransport(handler)
    return calls


def ask(language="ta"):
    return client.post(CHAT, json={"message": "pension help", "language": language})


def test_health():
    assert client.get("/api/v1/health").json()["status"] == "ok"


def test_chat_translates():
    fake()
    body = ask().json()
    assert body["response"] == "T:answer" and body["notices"] == []


def test_english_uses_no_translation():
    calls = fake()
    assert ask("en").json()["response"] == "answer"
    assert not any("translate" in c for c in calls)


def test_google_limit_falls_back_and_stops_calling():
    calls = fake(google=403)
    assert ask().json()["notices"] == ["translation_unavailable"]
    ask()
    assert sum("translate" in c for c in calls) == 1


def test_own_budget_blocks_before_google(monkeypatch):
    calls = fake()
    monkeypatch.setattr(settings, "google_daily_limit", 3)
    assert ask().json()["response"] == "answer"
    assert not any("translate" in c for c in calls)


def test_sarvam_credits_over():
    calls = fake(llm=402)
    response = ask("en")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "credits_exhausted"
    ask("en")
    assert len(calls) == 1


def upload(kind="audio/webm"):
    return client.post(VOICE, files={"audio": ("a.webm", b"123", kind)}, data={"language": "hi"})


def test_voice():
    fake()
    assert upload().json()["audio_base64"] == "QUJD"


def test_voice_keeps_text_when_speech_fails():
    fake(tts=402)
    body = upload().json()
    assert body["audio_base64"] is None and body["response"]


def test_validation():
    assert upload("text/plain").status_code == 415
    assert ask("fr").json()["error"]["code"] == "unsupported_language"
    assert client.post(CHAT, json={"message": "  "}).status_code == 422


def test_rate_limit(monkeypatch):
    fake()
    monkeypatch.setattr(settings, "rate_per_ip", 2)
    assert [ask("en").status_code for _ in range(3)] == [200, 200, 429]


def test_id_numbers_are_hidden_from_the_ai():
    sent = []

    def handler(request):
        sent.append(request.content.decode())
        return httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]})

    http.transport = httpx.MockTransport(handler)
    client.post(CHAT, json={"message": "my number is 1234 5678 9012", "language": "en"})
    assert "5678" not in sent[0]


def test_mock_mode(monkeypatch):
    monkeypatch.setattr(settings, "sarvam_api_key", "")
    monkeypatch.setattr(settings, "google_api_key", "")
    monkeypatch.setattr(settings, "allow_mock", True)
    assert "mock_response" in ask().json()["notices"]
    assert "mock_response" in upload().json()["notices"]
