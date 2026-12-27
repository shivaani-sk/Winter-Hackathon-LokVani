"""The website's requests, against the real app."""
import json

import httpx
import pytest

from app.config import settings
from app.logic.provider import detect_intent, is_status_question
from app.services import http

CHAT = "/api/v1/assistant/chat"


@pytest.mark.parametrize("text", [
    "I need an Income Certificate", "எனக்கு வருமானச் சான்றிதழ் வேண்டும்", "வருமான சான்று",
    "मुझे आय प्रमाण पत्र चाहिए", "আমার আয়ের শংসাপত্র দরকার",
    "నాకు ఆదాయ ధృవీకరణ పత్రం కావాలి", "ನನಗೆ ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ ಬೇಕು", "എനിക്ക് വരുമാന സർട്ടിഫിക്കറ്റ് വേണം",
])
def test_income_certificate_is_recognised(text):
    assert detect_intent(text) == "income_certificate"


@pytest.mark.parametrize("text", ["income tax refund", "Tell me about my company", "ஆதார் முகவரி"])
def test_other_questions_are_not(text):
    assert detect_intent(text) is None


def test_every_website_endpoint_exists(client):
    assert client.get("/api/v1/health").status_code == 200
    assert client.get("/api/v1/services").json()["services"]
    assert client.post("/api/v1/documents/upload").json()["error"]["code"] == "INVALID_REQUEST"


def test_chat_returns_guidance_in_tamil(client):
    data = client.post("/api/v1/assistant/chat", json={"message": "income certificate", "language": "ta"}).json()
    assert data["success"] and data["language"] == "ta" and data["intent"] == "income_certificate"
    assert "வருமானச்" in data["response"] and "[ta]" not in data["response"]
    assert len(data["guidance"]["documents"]) == 5
    assert data["verified"] is False
    assert all(source["url"].startswith("https://") for source in data["sources"])


def sarvam_replies(monkeypatch, status=200):
    """Uses a pretend Sarvam and returns the list of requests it receives."""
    seen = []

    def handler(request):
        seen.append((request.url.path, request.content))
        if status != 200:
            return httpx.Response(status, json={"error": {"message": "no"}})
        if request.url.path == "/speech-to-text":
            return httpx.Response(200, json={"transcript": "வருமானச் சான்றிதழ் 9876543210"})
        if request.url.path == "/text-to-speech":
            return httpx.Response(200, json={"audios": ["QUJD"]})
        return httpx.Response(200, json={"choices": [{"message": {"content": "AI பதில்"}}]})

    monkeypatch.setattr(settings, "sarvam_api_key", "s")
    monkeypatch.setattr(http, "transport", httpx.MockTransport(handler))
    return seen


def test_live_ai_gets_the_facts_without_google(client, monkeypatch):
    seen = sarvam_replies(monkeypatch)
    data = client.post(CHAT, json={"message": "வருமானச் சான்றிதழ்", "language": "ta"}).json()
    assert data["response"] == "AI பதில்" and data["notices"] == [] and data["provider"] == "sarvam"
    assert "முகவரிச்" in data["guidance"]["documents"][1]
    system = json.loads(seen[0][1])["messages"][0]["content"]
    assert len(seen) == 1 and "address proof" in system and "in Tamil" in system


def test_guidance_survives_when_ai_fails(client, monkeypatch):
    sarvam_replies(monkeypatch, status=402)
    data = client.post(CHAT, json={"message": "income certificate", "language": "hi"}).json()
    assert data["success"] and data["guidance"]["steps"] and "आय प्रमाण पत्र" in data["response"]
    assert data["provider"] == "guidance" and data["notices"] == ["assistant_unavailable:credits_exhausted"]


@pytest.mark.parametrize("text", [
    "How can I check my application status?", "என் விண்ணப்பத்தின் நிலையை எப்படிப் பார்ப்பது?",
    "నా దరఖాస్తు స్థితిని ఎలా చూడాలి?", "ನನ್ನ ಅರ್ಜಿಯ ಸ್ಥಿತಿಯನ್ನು ಹೇಗೆ ನೋಡುವುದು?",
    "എന്റെ അപേക്ഷയുടെ നില എങ്ങനെ നോക്കാം?", "मैं अपने आवेदन की स्थिति कैसे देखूँ?",
    "আমার আবেদনের অবস্থা কীভাবে দেখব?",
])
def test_status_question_gets_the_official_link(client, text):
    assert is_status_question(text)
    data = client.post(CHAT, json={"message": text, "language": "ta"}).json()
    assert data["guidance"] is None and "edistricts" in data["sources"][0]["url"]


def test_explaining_a_document(client, monkeypatch):
    request = {"message": "SALARY CERTIFICATE for income certificate " + "x" * 3000,
               "language": "ta", "task": "explain_document"}
    assert client.post(CHAT, json=request).status_code == 503  # no key: no fake explanation
    seen = sarvam_replies(monkeypatch)
    data = client.post(CHAT, json=request).json()
    assert data["response"] == "AI பதில்" and data["guidance"] is None
    assert "document they uploaded" in json.loads(seen[0][1])["messages"][0]["content"]


def test_voice_in_tamil(client, monkeypatch):
    seen = sarvam_replies(monkeypatch)
    data = client.post("/api/v1/assistant/voice", files={"audio": ("a.webm", b"123", "audio/webm;codecs=opus")},
                       data={"language": "ta"}).json()
    assert data["audio_base64"] == "QUJD" and data["audio_mime_type"] == "audio/mpeg"
    assert data["intent"] == "income_certificate" and "98765" not in data["transcript"]
    assert [path for path, _ in seen] == ["/speech-to-text", "/v2/chat/completions", "/text-to-speech"]


def test_voice_without_a_key_is_labelled(client):
    data = client.post("/api/v1/assistant/voice", files={"audio": ("a.webm", b"123", "audio/webm")},
                       data={"language": "ta"}).json()
    assert data["notices"] == ["mock_response"] and data["audio_base64"] is None
