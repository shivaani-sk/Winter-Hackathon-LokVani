# LokVani Shared API Contract

**Team Cipher**
- **Person 1:** Frontend (UI, audio recording/playback, language selector)
- **Person 2:** Backend AI (FastAPI, AI routing, multilingual translation, STT/TTS)
- **Person 3:** Knowledge & Guidance (Document processing, guidance logic, verified public-service dataset)

Base URL (local): `http://localhost:8000`
API Prefix: `/api/v1`

---

## 1. Health Check

### `GET /api/v1/health` (also `/health`, used by Render)
Used by Render and monitoring tools to verify service availability.

**Response (`200 OK`):**
```json
{
  "status": "ok",
  "service": "lokvani-backend",
  "version": "1.0.0",
  "mode": "mock"
}
```

---

## 2. Assistant Chat

### `POST /api/v1/assistant/chat`
Processes a user text query, optionally detects/translates language, routes to the AI provider (with automatic fallback), and returns structured guidance.

**Request Body (`application/json`):**
```json
{
  "message": "How do I apply for an Aadhaar card update?",
  "language": "en",
  "session_id": "optional-session-id",
  "context": {
    "state": "optional-user-state",
    "service_category": "optional-category"
  }
}
```
- `message` (string, required, 1–4000 chars): User's question.
- `language` (string, optional, default `"auto"`): ISO 639-1 code (`en`, `hi`, `ta`, `te`, `bn`, `mr`, `kn`, `ml`, `gu`, `pa`, `or`) or `"auto"` for automatic detection.
- `session_id` (string, optional): Client session identifier for continuity.
- `context` (object, optional): Extra metadata (e.g., location/state or service category).

**Response (`200 OK`):**
```json
{
  "success": true,
  "response": "Here is what you need for an income certificate in Tamil Nadu.",
  "language": "en",
  "intent": "income_certificate",
  "guidance": {"documents": ["Photo of the applicant"], "steps": ["Collect the documents in the checklist."]},
  "verified": false,
  "sources": [
    {"title": "Tamil Nadu e-Sevai portal", "category": "certificate", "verified": false, "url": "https://tnesevai.tn.gov.in/"}
  ],
  "reply": "same text as response",
  "detected_language": "en",
  "response_language": "en",
  "provider": "guidance",
  "fallback_used": false,
  "session_id": "optional-session-id"
}
```
- `intent` and `guidance` are `null` when the question is not about a supported service.
- `verified` is true only after a teammate has checked the service's sources.

---

## 3. Assistant Voice

### `POST /api/v1/assistant/voice`
Accepts an audio file upload, transcribes speech to text (STT), generates an AI response, and synthesizes a spoken reply (TTS).

**Request (`multipart/form-data`):**
- `audio` (file, required): Audio file (`wav`, `mp3`, `m4a`, `ogg`, `webm`). Max size: 10 MB.
- `language` (string, optional, default `"auto"`): Preferred input/output language code or `"auto"`.
- `session_id` (string, optional): Client session identifier.

**Response (`200 OK`):**
```json
{
  "success": true,
  "transcript": "How can I check my ration card status?",
  "response": "same text as reply",
  "language": "en",
  "intent": null,
  "guidance": null,
  "sources": [],
  "verified": false,
  "reply": "You can check your ration card status on the NFSA portal or your state's PDS website.",
  "detected_language": "en",
  "response_language": "en",
  "audio_base64": "UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=",
  "audio_format": "wav",
  "provider": "mock-primary",
  "fallback_used": false,
  "session_id": "optional-session-id"
}
```

---

## 4. Standard Error Response

All `4xx` and `5xx` errors return a consistent JSON structure without leaking internal secrets or stack traces:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable description of what went wrong.",
    "details": {}
  }
}
```

Common error codes:
- `VALIDATION_ERROR` (`422`)
- `INVALID_AUDIO_FILE` (`400`)
- `PAYLOAD_TOO_LARGE` (`413`)
- `AI_PROVIDER_UNAVAILABLE` (`503`)
- `CONFIGURATION_ERROR` (`500`)
- `INTERNAL_SERVER_ERROR` (`500`)

---

## 5. Integration Boundary with Person 3

Person 2's AI pipeline calls an abstract `GuidanceProvider` interface (`backend/app/services/guidance_interface.py`) to fetch verified public-service context before generating a response. Person 3 implements it in `backend/app/logic/provider.py`. Documents and services endpoints are in `api-contract-documents.md`.
