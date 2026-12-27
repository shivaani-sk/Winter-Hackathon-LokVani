"""The website's requests, against the real app."""
import pytest

from app.logic.provider import detect_intent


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


def test_live_ai_gets_the_guidance(client, monkeypatch):
    seen = {}

    async def fake_reply(self, prompt, system_prompt="", context=""):
        seen["context"] = context
        from app.services.ai_router import AIRouteResult
        return AIRouteResult(reply="AI reply", provider="live", fallback_used=False)

    monkeypatch.setenv("AI_MODE", "live")
    monkeypatch.setattr("app.routes.chat.AIRouter.generate_reply", fake_reply)
    data = client.post("/api/v1/assistant/chat", json={"message": "income certificate", "language": "en"}).json()
    assert data["response"] == "AI reply" and data["guidance"]
    assert "address proof" in seen["context"]


def test_voice_has_the_fields_the_website_reads(client):
    data = client.post("/api/v1/assistant/voice", files={"audio": ("a.wav", b"RIFFxxxx")}, data={"language": "en"}).json()
    assert data["success"] and data["response"] and data["audio_base64"]
