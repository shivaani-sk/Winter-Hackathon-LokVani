# LokVani Backend (Team Cipher – Person 2)

Multilingual public-service assistant backend built with **FastAPI**, featuring:
- **Primary + Backup AI Router** with automatic fallback on retryable failures (timeouts, rate limits, 5xx errors).
- **Multilingual Translation & Speech** via a clean `SarvamAdapter` (mock mode works out of the box with zero API keys).
- **Clean Integration Boundary** (`GuidanceProvider`) for Person 3's document processing and verified service dataset.

---

## Project Structure

```text
backend/
  app/
    core/
      config.py             # Environment-based configuration
      exceptions.py         # Controlled, credential-safe error hierarchy
      logging.py            # Structured logging setup
    routes/
      chat.py               # POST /api/v1/assistant/chat
      voice.py              # POST /api/v1/assistant/voice
    schemas/
      chat.py               # Chat request/response models
      voice.py              # Voice response model
    services/
      ai_provider.py        # Primary & backup mock/live AI providers
      ai_router.py          # Automatic fallback router
      guidance_interface.py # Interface for Person 3's guidance module
      sarvam.py             # Sarvam AI adapter (detect, translate, STT, TTS)
      translation.py        # High-level translation service
      speech_to_text.py     # Audio upload validation & STT
      text_to_speech.py     # Base64 TTS synthesis
    main.py                 # FastAPI app factory, CORS, error handlers, /health
  tests/
    conftest.py
    test_health.py
    test_chat.py
    test_ai_fallback.py
    test_voice.py
  .env.example
  requirements.txt
  README.md
  IMPLEMENTATION_PROGRESS.md
```

---

## Local Setup & Running

1. **Navigate to `backend/` and install dependencies:**
   ```bash
   cd backend
   pip install -r requirements.txt
   ```

2. **Configure environment variables (optional in mock mode):**
   ```bash
   cp .env.example .env
   ```
   By default, `AI_MODE=mock` and `SARVAM_MODE=mock`, so no external API keys are needed.

3. **Start the development server:**
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
   - Health check: `http://localhost:8000/health`
   - Interactive API docs: `http://localhost:8000/docs`

4. **Run automated tests:**
   ```bash
   cd backend
   python -m pytest -v
   ```

---

## Switching to Live AI / Sarvam APIs Later

Update your `.env` or Render environment variables (no route changes required):
- Set `AI_MODE=live` and provide `PRIMARY_AI_API_KEY`, `PRIMARY_AI_BASE_URL`, `PRIMARY_AI_MODEL`, plus the `BACKUP_AI_*` equivalents.
- Set `SARVAM_MODE=live` and provide `SARVAM_API_KEY`.

---

## Render Deployment (Free Tier)

Deploy as a **Web Service** on Render (see also `render.yaml` at repo root):
- **Root Directory:** `backend`
- **Runtime:** Python 3
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/health`
- **Environment Variables:**
  - `AI_MODE=mock` (or `live` with provider keys)
  - `SARVAM_MODE=mock` (or `live` with `SARVAM_API_KEY`)
  - `CORS_ORIGINS=https://your-frontend-url.com`
