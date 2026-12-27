# backend/app/routes/voice.py  (Person 2)
from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.config import settings
from app.errors import AppError
from app.schemas import VoiceResponse, check_language
from app.services import assistant, sarvam
from app.services.document_ai import mask_sensitive
from app.services.ratelimit import limit

router = APIRouter()


@router.post("/assistant/voice", response_model=VoiceResponse, dependencies=[Depends(limit)])
async def voice(
    audio: UploadFile = File(...),
    language: str = Form("en"),
    session_id: str = Form("anonymous", max_length=100),
):
    language = check_language(language)
    content_type = (audio.content_type or "").split(";")[0].strip().lower()
    if not (content_type.startswith("audio/") or content_type == "video/webm"):
        raise AppError("invalid_audio", "Upload an audio file.", 415)
    data = await audio.read(settings.max_audio_bytes + 1)
    if not data:
        raise AppError("invalid_audio", "The audio file is empty.", 422)
    if len(data) > settings.max_audio_bytes:
        raise AppError("audio_too_large", "Audio must be under 5 MB.", 413)

    mock = not settings.sarvam_api_key and settings.allow_mock
    transcript = "I need an income certificate" if mock else await sarvam.transcribe(
        data, audio.filename or "recording.webm", content_type, language)

    result = await assistant.answer(transcript, language)
    result.update(transcript=mask_sensitive(transcript),
                  audio_base64=None, audio_mime_type=None)
    if mock:
        result["notices"] = ["mock_response"]
        return result
    try:  # if speech fails, the user still gets the text answer
        result["audio_base64"] = await sarvam.speak(result["response"], language)
        result["audio_mime_type"] = "audio/mpeg"
    except AppError as exc:
        result["notices"].append("audio_unavailable:" + exc.code)
    return result
