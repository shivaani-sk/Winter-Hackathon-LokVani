# LokVani API contract (v1)

Base URL: `http://localhost:8000` (local) or your Render URL.
Languages: `en hi ta te kn ml mr bn gu pa or`.
Changes to this file need agreement from all three developers.

## GET /api/v1/health, also /health  (Person 2)
`{ "success": true, "status": "ok", "languages": [...], "translation": "configured|not_configured|limit_reached", "ai_voice": "...", "translation_characters": {...} }`

## POST /api/v1/assistant/chat  (Person 2) — JSON
Request: `{ "message": "1-4000 chars", "language": "ta", "session_id": "demo-001", "task": "question" }`

`task` is optional. Use `explain_document` when the message is text read from an uploaded file.

Response:
```json
{
  "success": true,
  "response": "text in the chosen language",
  "language": "ta",
  "intent": "income_certificate",
  "guidance": { "documents": ["..."], "steps": ["..."] },
  "sources": [{ "title": "...", "url": "https://..." }],
  "verified": false,
  "notices": [],
  "provider": "sarvam"
}
```

## POST /api/v1/assistant/voice  (Person 2) — multipart/form-data
Fields: `audio` (file, max 30 seconds and 5 MB), `language`, `session_id`.
Response: all chat fields plus `transcript`, `audio_base64` (MP3 or null), `audio_mime_type`.

- `intent` and `guidance` are `null` when the question is not about a supported service.
- `provider` is `guidance` when `response` is the prepared text instead of an AI answer.
- `verified` is true only after a teammate has checked the service's sources.

## notices (show a small message; the request still succeeded)
- `translation_unavailable` — text may be in English or translated by the AI
- `assistant_unavailable:<code>` — only the stored guidance is shown
- `audio_unavailable:<code>` — show text only
- `mock_response` — fake data, key not set

## Errors (all endpoints)
`{ "success": false, "error": { "code": "...", "message": "...", "retryable": false } }`

| HTTP | code |
|---|---|
| 413 | audio_too_large |
| 415 | invalid_audio |
| 422 | invalid_request, unsupported_language, invalid_audio, no_speech |
| 429 | rate_limited |
| 500 | internal_error |
| 502 | upstream_error |
| 503 | credits_exhausted, service_not_configured |

## Person 3 endpoints
See `api-contract-documents.md`.

The session_id is accepted but no conversation history is stored in v1.
