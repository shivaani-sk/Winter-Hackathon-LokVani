# backend/app/main.py  (Person 2)
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.config import LANGUAGES, settings
from app.errors import AppError
from app.routes import chat, documents, services, voice
from app.services import quota, sarvam, translator

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("lokvani")

app = FastAPI(title="LokVani API", version="1.0.0")


@app.middleware("http")
async def catch_unexpected(request: Request, call_next):
    try:
        return await call_next(request)
    except Exception:
        log.exception("unhandled error on %s", request.url.path)
        return JSONResponse(AppError("internal_error", "Something went wrong.", 500, True).body(), 500)


# Added after the middleware above so that error replies also carry CORS headers.
app.add_middleware(CORSMiddleware, allow_origins=settings.frontend_origins,
                   allow_methods=["GET", "POST"], allow_headers=["*"])


@app.exception_handler(AppError)
async def on_app_error(_: Request, exc: AppError):
    return JSONResponse(exc.body(), exc.status)


@app.exception_handler(RequestValidationError)
async def on_validation_error(_: Request, exc: RequestValidationError):
    fields = ", ".join(sorted({str(e["loc"][-1]) for e in exc.errors()}))
    return JSONResponse(AppError("invalid_request", f"Check these fields: {fields}", 422).body(), 422)


@app.exception_handler(HTTPException)
async def on_http_error(_: Request, exc: HTTPException):
    return JSONResponse(AppError("http_error", str(exc.detail), exc.status_code).body(), exc.status_code)


def _state(key: str, breaker) -> str:
    if not key:
        return "not_configured"
    return "limit_reached" if breaker.is_open else "configured"


@app.get("/")
@app.get("/health")
@app.get("/api/v1/health")
async def health():
    return {
        "success": True, "status": "ok", "languages": list(LANGUAGES),
        "translation": _state(settings.google_api_key, translator.breaker),
        "ai_voice": _state(settings.sarvam_api_key, sarvam.breaker),
        "translation_characters": quota.usage(),
    }


app.include_router(chat.router, prefix="/api/v1")
app.include_router(voice.router, prefix="/api/v1")
app.include_router(services.router)
app.include_router(documents.router)
