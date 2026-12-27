# LokVani

**Public services, in your language.** LokVani helps people understand what a government service needs, step by step, in the language they are comfortable with.

Built by **Team Cipher** for the Winter Hackathon.

**Live site:** https://lokvani-cipher.onrender.com

The free server sleeps when nobody uses it, so the first visit can take about a minute to connect. Sign in with any email address and a made-up password. It is a demo sign-in, and nothing is checked or stored.

## What it does

- **Guides you through a service.** The first one is the Tamil Nadu income certificate (REV-103): documents, steps and official sources.
- **Works in 7 languages:** English, Tamil, Telugu, Kannada, Malayalam, Hindi and Bengali. The whole website changes, not just the answers.
- **Checks your documents.** Upload a PDF, JPG or PNG to see which required documents you have.
- **Points out name differences** between documents, including initials such as "P Kumar" and "Palani Kumar". These are reminders to check, never a rejection.
- **Protects your details.** Aadhaar, PAN, phone and other long numbers are hidden before text is shown or sent to the AI. Names and addresses are not hidden, and voice recordings are sent to Sarvam as they are. Uploads are kept in memory for up to 15 minutes.
- **Comes with a Chrome extension** that opens the assistant on top of other websites.

## Current status

| Part | Status |
|---|---|
| Income certificate guidance, document checks, languages | Working |
| Income certificate details | Draft, not yet confirmed with e-Sevai |
| AI answers, voice, document explanations | Built with Sarvam AI. Without a key on the server, these are labelled sample replies or unavailable |
| Reading photos and scans | English and Tamil only |

Please use made-up documents, not real ones.

## How it is built

| Folder | What it contains |
|---|---|
| `lokvani_ui/` | Website and Chrome extension (React, TypeScript, Vite) |
| `backend/` | API (Python, FastAPI), with Tesseract for reading images |
| `shared/` | The API contract between the website and the backend |
| `render.yaml` | Deployment to Render |

## Run it on your computer

You need Python 3.13 or newer and Node.js 22 or newer. To read photos and scans, also install [Tesseract](https://github.com/tesseract-ocr/tesseract) with its Tamil language data.

**Backend**, on Windows:

```
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

On macOS or Linux, use `source venv/bin/activate` instead. On Windows, if Tesseract isn't found, set `TESSERACT_CMD` to the full path of `tesseract.exe`.

**Website**, in a second terminal:

```
cd lokvani_ui
npm ci
npm run dev
```

Then open http://localhost:5173. No API keys are needed to start. For real AI answers and voice, add a Sarvam key as described in `backend/README.md`.

**Tests:**

```
cd backend
python -m pytest
```

## Chrome extension

```
cd lokvani_ui
npm ci
npm run build:extension
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose `lokvani_ui/dist-extension`.
3. Click the LokVani icon on any website.

The extension uses the live backend. To use a local one, set `VITE_API_BASE_URL=http://localhost:8000` in the terminal before building.

## Adding things

- **A service:** add it to `backend/app/logic/data/services.json`, and add the words people use for it to `backend/app/logic/provider.py`. It shows as verified only after someone fills in `checked_by` and `checked_on`.
- **Website text:** add it to every file in `lokvani_ui/src/locales/`. The build fails if a language is missing one.
- **Settings and keys:** see `backend/.env.example`. Never commit a real `.env` file or an API key.

## Team

- **Shivaani:** website and Chrome extension
- **Nithin:** AI, translation and voice
- **Hirthick:** guidance, documents and service data
