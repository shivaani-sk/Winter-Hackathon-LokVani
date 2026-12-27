# LokVani backend

FastAPI backend for chat, voice, guidance and documents. The endpoints are described in `../shared/`.

## Run it

See the main `README.md`. To use real AI, copy `.env.example` to `.env`, add the Sarvam key and restart the server. Without a key, it uses the prepared guidance and labelled sample replies. Never commit `.env`.

Tests need no keys and never use the network: `python -m pytest`

## How an answer is made

1. Aadhaar, PAN, phone and other long numbers are hidden.
2. `logic/provider.py` looks for prepared guidance on the question.
3. Sarvam answers in the user's language, using only those facts.
4. If Sarvam fails, the prepared guidance is still shown.

A Google Translate key is optional. With one, Sarvam answers in English and Google translates.

## Where things are

| Path in `app/` | What it does | Owner |
|---|---|---|
| `main.py`, `config.py`, `errors.py`, `schemas.py` | App, settings, error format, request and response shapes | Person 2 |
| `routes/chat.py`, `routes/voice.py` | Chat and voice endpoints | Person 2 |
| `services/assistant.py` | Builds each answer, with fallbacks | Person 2 |
| `services/sarvam.py`, `services/translator.py` | Sarvam and Google | Person 2 |
| `services/ratelimit.py`, `services/quota.py` | Limits that protect free credits | Person 2 |
| `routes/documents.py`, `routes/services.py` | Documents and services endpoints | Person 3 |
| `services/document_ai.py`, `services/document_store.py` | Reading and temporarily keeping uploads | Person 3 |
| `logic/` | Guidance, checklist, name checks and service data | Person 3 |

## Deploying

Render uses `../render.yaml`. Add `SARVAM_API_KEY` in the Render dashboard under the backend's **Environment** settings.
