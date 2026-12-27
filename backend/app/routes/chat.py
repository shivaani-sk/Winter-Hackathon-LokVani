"""Chat endpoint for LokVani multilingual public-service assistant."""

from typing import Any

from fastapi import APIRouter

from app.core.config import Settings, get_settings
from app.logic.provider import ServiceGuidanceProvider
from app.schemas.chat import ChatRequest, ChatResponse, ChatSource
from app.services.ai_provider import build_ai_providers
from app.services.ai_router import AIRouter
from app.services.sarvam import SarvamAdapter
from app.services.translation import TranslationService

router = APIRouter(prefix="/api/v1/assistant", tags=["Assistant"])

SYSTEM_PROMPT = (
    "You are LokVani, a helpful and accurate Indian public-service assistant. "
    "Provide clear, step-by-step guidance using only verified public-service information."
)


async def answer(
    text: str,
    language: str,
    settings: Settings,
    translator: TranslationService,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Shared by chat and voice: guidance lookup, AI reply and translation."""
    english_query = await translator.to_english(text=text, source_language=language)
    result = await ServiceGuidanceProvider().lookup(
        query=f"{text}\n{english_query}",
        language=language,
        metadata=metadata,
    )

    if result.guidance and settings.ai_mode == "mock":
        # The mock AI knows nothing about this service, so use the prepared text.
        reply, provider, fallback_used = result.intro, "guidance", False
        if result.language != language:
            reply = await translator.from_english(text=reply, target_language=language)
    else:
        primary, backup = build_ai_providers(settings)
        routed = await AIRouter(primary=primary, backup=backup).generate_reply(
            prompt=english_query,
            system_prompt=SYSTEM_PROMPT,
            context=result.context_text,
        )
        reply = await translator.from_english(text=routed.reply, target_language=language)
        provider, fallback_used = routed.provider, routed.fallback_used

    return {
        "response": reply,
        "reply": reply,
        "language": language,
        "detected_language": language,
        "response_language": language,
        "intent": result.intent,
        "guidance": result.guidance,
        "verified": result.verified,
        "sources": [
            ChatSource(title=s.title, category=s.category, verified=s.verified, url=s.url)
            for s in result.sources
        ],
        "provider": provider,
        "fallback_used": fallback_used,
    }


@router.post("/chat", response_model=ChatResponse)
async def assistant_chat(payload: ChatRequest) -> ChatResponse:
    """Process a multilingual text query through translation, guidance, and AI routing."""
    settings = get_settings()
    translator = TranslationService(SarvamAdapter(settings))
    language = await translator.resolve_language(
        text=payload.message,
        requested_language=payload.language,
    )
    fields = await answer(payload.message, language, settings, translator, payload.context)
    return ChatResponse(**fields, session_id=payload.session_id)
