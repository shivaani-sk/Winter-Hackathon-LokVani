"""Chat endpoint for LokVani multilingual public-service assistant."""

from fastapi import APIRouter

from app.core.config import get_settings
from app.schemas.chat import ChatRequest, ChatResponse, ChatSource
from app.services.ai_provider import build_ai_providers
from app.services.ai_router import AIRouter
from app.services.guidance_interface import StubGuidanceProvider
from app.services.sarvam import SarvamAdapter
from app.services.translation import TranslationService

router = APIRouter(prefix="/api/v1/assistant", tags=["Assistant"])

SYSTEM_PROMPT = (
    "You are LokVani, a helpful and accurate Indian public-service assistant. "
    "Provide clear, step-by-step guidance using only verified public-service information."
)


@router.post("/chat", response_model=ChatResponse)
async def assistant_chat(payload: ChatRequest) -> ChatResponse:
    """Process a multilingual text query through translation, guidance, and AI routing."""
    settings = get_settings()
    sarvam = SarvamAdapter(settings)
    translator = TranslationService(sarvam)
    guidance_provider = StubGuidanceProvider()

    primary, backup = build_ai_providers(settings)
    ai_router = AIRouter(primary=primary, backup=backup)

    detected_language = await translator.resolve_language(
        text=payload.message,
        requested_language=payload.language,
    )
    english_query = await translator.to_english(
        text=payload.message,
        source_language=detected_language,
    )

    guidance = await guidance_provider.lookup(
        query=english_query,
        language=detected_language,
        metadata=payload.context,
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

    sources = [
        ChatSource(title=src.title, category=src.category, verified=src.verified)
        for src in guidance.sources
    ]

    return ChatResponse(
        reply=localized_reply,
        detected_language=detected_language,
        response_language=detected_language,
        provider=route_result.provider,
        fallback_used=route_result.fallback_used,
        sources=sources,
        session_id=payload.session_id,
    )
