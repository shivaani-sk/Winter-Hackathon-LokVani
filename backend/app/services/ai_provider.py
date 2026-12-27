"""Independent AI provider interfaces, mock implementations, and HTTP adapter."""

from abc import ABC, abstractmethod
from dataclasses import dataclass

import httpx

from app.core.config import Settings
from app.core.exceptions import (
    ConfigurationError,
    ProviderAuthError,
    ProviderError,
    ProviderRateLimitError,
    ProviderServerError,
    ProviderTimeoutError,
)
from app.core.logging import get_logger

logger = get_logger(__name__)


@dataclass(frozen=True)
class AIProviderResponse:
    """Normalized response returned by any AI provider."""

    text: str
    provider_name: str
    model: str = ""


class AIProvider(ABC):
    """Abstract base class for independent AI providers."""

    @property
    @abstractmethod
    def name(self) -> str:
        """Human-readable identifier for this provider."""

    @abstractmethod
    async def generate(
        self,
        prompt: str,
        system_prompt: str = "",
        context: str = "",
    ) -> AIProviderResponse:
        """Generate a text response for the given prompt and optional context."""


class MockPrimaryAIProvider(AIProvider):
    """Primary mock AI provider with realistic public-service sample responses."""

    @property
    def name(self) -> str:
        return "mock-primary"

    async def generate(
        self,
        prompt: str,
        system_prompt: str = "",
        context: str = "",
    ) -> AIProviderResponse:
        lowered = prompt.lower()
        if "aadhaar" in lowered:
            reply = (
                "To update or check your Aadhaar details, visit the official myAadhaar portal "
                "(myaadhaar.uidai.gov.in) or book an appointment at your nearest Aadhaar Seva Kendra "
                "with your supporting identity or address proof."
            )
        elif "ration" in lowered:
            reply = (
                "You can check your ration card status or apply for updates through the National Food "
                "Security Portal (nfsa.gov.in) or your state's Public Distribution System (PDS) portal."
            )
        elif "pan" in lowered:
            reply = (
                "For PAN card application or correction, use the official Protean (NSDL) or UTIITSL "
                "portal with your Aadhaar-based e-KYC or valid identity documents."
            )
        elif "passport" in lowered:
            reply = (
                "To apply for or renew an Indian passport, register on Passport Seva "
                "(passportindia.gov.in), fill out the application form, pay the fee, and book a PSK appointment."
            )
        else:
            reply = (
                "LokVani Assistant: I can help you with Indian public services such as Aadhaar, "
                "Ration Card, PAN Card, Passport, and welfare schemes. Please share the specific "
                "service you need help with."
            )

        if context:
            reply = f"{reply}\n\nVerified reference: {context}"

        return AIProviderResponse(text=reply, provider_name=self.name, model="mock-v1")


class MockBackupAIProvider(AIProvider):
    """Independent backup mock AI provider used when primary fails."""

    @property
    def name(self) -> str:
        return "mock-backup"

    async def generate(
        self,
        prompt: str,
        system_prompt: str = "",
        context: str = "",
    ) -> AIProviderResponse:
        lowered = prompt.lower()
        if "aadhaar" in lowered:
            reply = (
                "[Backup Guidance] Aadhaar updates can be requested online via myAadhaar or in person "
                "at an authorized Aadhaar Seva Kendra."
            )
        elif "ration" in lowered:
            reply = (
                "[Backup Guidance] Check your ration card application or beneficiary status on your "
                "state PDS portal or nfsa.gov.in."
            )
        else:
            reply = (
                "[Backup Guidance] Please verify your eligibility and required documents on the "
                "official government portal for your requested public service."
            )

        if context:
            reply = f"{reply} ({context})"

        return AIProviderResponse(text=reply, provider_name=self.name, model="mock-backup-v1")


class ConfigurableHTTPProvider(AIProvider):
    """Environment-configurable OpenAI-compatible HTTP AI provider."""

    def __init__(
        self,
        provider_name: str,
        api_key: str,
        base_url: str,
        model: str,
        timeout_seconds: float = 10.0,
    ) -> None:
        self._name = provider_name
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._model = model
        self._timeout_seconds = timeout_seconds

    @property
    def name(self) -> str:
        return self._name

    async def generate(
        self,
        prompt: str,
        system_prompt: str = "",
        context: str = "",
    ) -> AIProviderResponse:
        if not self._api_key or not self._base_url or not self._model:
            raise ProviderAuthError(self._name)

        user_content = prompt if not context else f"Context:\n{context}\n\nQuestion:\n{prompt}"
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": user_content})

        url = f"{self._base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self._model,
            "messages": messages,
            "temperature": 0.2,
        }

        try:
            async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                response = await client.post(url, json=payload, headers=headers)
        except httpx.TimeoutException as exc:
            logger.warning("AI provider '%s' timed out.", self._name)
            raise ProviderTimeoutError(self._name, self._timeout_seconds) from exc
        except httpx.RequestError as exc:
            logger.warning("AI provider '%s' network error: %s", self._name, type(exc).__name__)
            raise ProviderServerError(self._name, status_code=503) from exc

        if response.status_code in (401, 403):
            raise ProviderAuthError(self._name)
        if response.status_code == 429:
            raise ProviderRateLimitError(self._name)
        if response.status_code >= 500:
            raise ProviderServerError(self._name, status_code=response.status_code)
        if response.status_code >= 400:
            raise ProviderError(
                message=f"Provider '{self._name}' rejected the request ({response.status_code}).",
                provider_name=self._name,
                retryable=False,
                status_code=502,
            )

        data = response.json()
        choices = data.get("choices", [])
        if not choices or not choices[0].get("message", {}).get("content"):
            raise ProviderServerError(self._name, status_code=502)

        return AIProviderResponse(
            text=choices[0]["message"]["content"].strip(),
            provider_name=self._name,
            model=self._model,
        )


def build_ai_providers(settings: Settings) -> tuple[AIProvider, AIProvider]:
    """Instantiate primary and backup AI providers based on configuration."""
    if settings.ai_mode == "mock":
        return MockPrimaryAIProvider(), MockBackupAIProvider()

    if settings.ai_mode == "live":
        primary = ConfigurableHTTPProvider(
            provider_name=settings.primary_ai_provider or "primary-live",
            api_key=settings.primary_ai_api_key,
            base_url=settings.primary_ai_base_url,
            model=settings.primary_ai_model,
            timeout_seconds=settings.primary_ai_timeout_seconds,
        )
        backup = ConfigurableHTTPProvider(
            provider_name=settings.backup_ai_provider or "backup-live",
            api_key=settings.backup_ai_api_key,
            base_url=settings.backup_ai_base_url,
            model=settings.backup_ai_model,
            timeout_seconds=settings.backup_ai_timeout_seconds,
        )
        return primary, backup

    raise ConfigurationError(
        message=f"Unsupported AI_MODE '{settings.ai_mode}'. Expected 'mock' or 'live'."
    )
