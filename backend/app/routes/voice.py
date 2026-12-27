"""Voice endpoint for LokVani speech-to-speech assistant."""

from fastapi import APIRouter, File, Form, UploadFile

from app.core.config import get_settings
from app.routes.chat import SYSTEM_PROMPT
from app.schemas.voice import VoiceResponse
from app.services.ai_provider import build_ai_providers
from app.services.ai_router import AIRouter
from app.services.guidance_interface import StubGuidanceProvider
from app.services.sarvam import SarvamAdapter
from app.services.speech_to_text import SpeechToTextService
from app.services.text_to_speech import TextToSpeechService
from app.services.translation import TranslationService

router = APIRouter(prefix="/api/v1/assistant", tags=["Assistant"])


@router.post("/voice", response_model=VoiceResponse)
async def assistant_voice(
    audio: UploadFile = File(..., description="Uploaded user voice recording."),
    language: str = Form(default="auto", description="Preferred language code or 'auto'."),
    session_id: str | None = Form(default=None, description="Optional client session ID."),
) -> VoiceResponse:
    """Transcribe user audio, generate AI guidance, and return synthesized voice reply."""
    settings = get_settings()
    sarvam = SarvamAdapter(settings)
    stt_service = SpeechToTextService(sarvam, max_size_bytes=settings.max_audio_size_bytes)
    tts_service = TextToSpeechService(sarvam)
    translator = TranslationService(sarvam)
    guidance_provider = StubGuidanceProvider()

    primary, backup = build_ai_providers(settings)
    ai_router = AIRouter(primary=primary, backup=backup)

    audio_bytes = await audio.read()
    transcript, detected_language = await stt_service.transcribe(
        audio_bytes=audio_bytes,
        filename=audio.filename or "",
        language=language.strip().lower() or "auto",
    )

    english_query = await translator.to_english(
        text=transcript,
        source_language=detected_language,
    )
    guidance = await guidance_provider.lookup(
        query=english_query,
        language=detected_language,
    )
    route_result = await ai_router.generate_reply(
        prompt=english_query,
        system_prompt=SYSTEM_PROMPT,
        context=guidance.context_text,
    )
    localized_reply = await translator.from_english(
        text=route_result.reply,
        target_language=detected_language,
    )
    audio_base64, audio_format = await tts_service.synthesize_base64(
        text=localized_reply,
        language=detected_language,
    )

    return VoiceResponse(
        transcript=transcript,
        reply=localized_reply,
        detected_language=detected_language,
        response_language=detected_language,
        audio_base64=audio_base64,
        audio_format=audio_format,
        provider=route_result.provider,
        fallback_used=route_result.fallback_used,
        session_id=session_id,
    )
