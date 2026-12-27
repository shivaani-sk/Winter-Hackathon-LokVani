"""AI router handling primary-to-backup fallback on retryable failures."""

from dataclasses import dataclass

from app.core.exceptions import AIProvidersUnavailableError, ProviderError
from app.core.logging import get_logger
from app.services.ai_provider import AIProvider

logger = get_logger(__name__)


@dataclass(frozen=True)
class AIRouteResult:
    """Result returned by AIRouter including which provider answered."""

    reply: str
    provider: str
    fallback_used: bool


class AIRouter:
    """Routes AI requests to the primary provider with controlled backup fallback."""

    def __init__(self, primary: AIProvider, backup: AIProvider) -> None:
        self.primary = primary
        self.backup = backup

    async def generate_reply(
        self,
        prompt: str,
        system_prompt: str = "",
        context: str = "",
    ) -> AIRouteResult:
        """Call primary provider first; fall back to backup only on retryable errors."""
        try:
            primary_response = await self.primary.generate(
                prompt=prompt,
                system_prompt=system_prompt,
                context=context,
            )
            return AIRouteResult(
                reply=primary_response.text,
                provider=primary_response.provider_name,
                fallback_used=False,
            )
        except ProviderError as primary_exc:
            if not primary_exc.retryable:
                logger.error(
                    "Primary provider '%s' failed with non-retryable error (%s); skipping backup.",
                    primary_exc.provider_name,
                    primary_exc.code,
                )
                raise

            logger.warning(
                "Primary provider '%s' failed with retryable error (%s); trying backup '%s'.",
                primary_exc.provider_name,
                primary_exc.code,
                self.backup.name,
            )

        try:
            backup_response = await self.backup.generate(
                prompt=prompt,
                system_prompt=system_prompt,
                context=context,
            )
            return AIRouteResult(
                reply=backup_response.text,
                provider=backup_response.provider_name,
                fallback_used=True,
            )
        except ProviderError as backup_exc:
            if not backup_exc.retryable:
                logger.error(
                    "Backup provider '%s' failed with non-retryable error (%s).",
                    backup_exc.provider_name,
                    backup_exc.code,
                )
                raise

            logger.error(
                "Both primary ('%s') and backup ('%s') AI providers failed.",
                self.primary.name,
                self.backup.name,
            )
            raise AIProvidersUnavailableError() from backup_exc
