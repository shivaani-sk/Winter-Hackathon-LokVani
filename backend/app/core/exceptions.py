"""Custom exceptions for controlled, credential-safe error handling."""

from typing import Any


class LokVaniError(Exception):
    """Base application error mapped to the shared JSON error contract."""

    def __init__(
        self,
        message: str,
        code: str = "INTERNAL_SERVER_ERROR",
        status_code: int = 500,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.details = details or {}


class ConfigurationError(LokVaniError):
    """Raised when required configuration or credentials are missing."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(
            message=message,
            code="CONFIGURATION_ERROR",
            status_code=500,
            details=details,
        )


class InvalidAudioError(LokVaniError):
    """Raised when an uploaded audio file is missing, empty, or unsupported."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(
            message=message,
            code="INVALID_AUDIO_FILE",
            status_code=400,
            details=details,
        )


class PayloadTooLargeError(LokVaniError):
    """Raised when an uploaded file exceeds the configured size limit."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(
            message=message,
            code="PAYLOAD_TOO_LARGE",
            status_code=413,
            details=details,
        )


class ProviderError(LokVaniError):
    """Base error raised by an AI or multilingual provider adapter."""

    def __init__(
        self,
        message: str,
        provider_name: str,
        retryable: bool = True,
        code: str = "AI_PROVIDER_ERROR",
        status_code: int = 502,
        details: dict[str, Any] | None = None,
    ) -> None:
        merged_details = {"provider": provider_name, **(details or {})}
        super().__init__(
            message=message,
            code=code,
            status_code=status_code,
            details=merged_details,
        )
        self.provider_name = provider_name
        self.retryable = retryable


class ProviderTimeoutError(ProviderError):
    """Raised when a provider exceeds its configured timeout."""

    def __init__(self, provider_name: str, timeout_seconds: float) -> None:
        super().__init__(
            message=f"Provider '{provider_name}' timed out after {timeout_seconds}s.",
            provider_name=provider_name,
            retryable=True,
            code="PROVIDER_TIMEOUT",
            status_code=504,
        )


class ProviderRateLimitError(ProviderError):
    """Raised when a provider returns HTTP 429 rate-limit."""

    def __init__(self, provider_name: str) -> None:
        super().__init__(
            message=f"Provider '{provider_name}' rate limit exceeded.",
            provider_name=provider_name,
            retryable=True,
            code="PROVIDER_RATE_LIMITED",
            status_code=429,
        )


class ProviderServerError(ProviderError):
    """Raised when a provider returns a 5xx server error."""

    def __init__(self, provider_name: str, status_code: int = 502) -> None:
        super().__init__(
            message=f"Provider '{provider_name}' returned a server error ({status_code}).",
            provider_name=provider_name,
            retryable=True,
            code="PROVIDER_SERVER_ERROR",
            status_code=502,
        )


class ProviderAuthError(ProviderError):
    """Raised when provider credentials are missing or rejected (non-retryable)."""

    def __init__(self, provider_name: str) -> None:
        super().__init__(
            message=f"Provider '{provider_name}' authentication failed or credentials are missing.",
            provider_name=provider_name,
            retryable=False,
            code="CONFIGURATION_ERROR",
            status_code=500,
        )


class AIProvidersUnavailableError(LokVaniError):
    """Raised when both primary and backup AI providers fail."""

    def __init__(self, message: str = "All AI providers are currently unavailable.") -> None:
        super().__init__(
            message=message,
            code="AI_PROVIDER_UNAVAILABLE",
            status_code=503,
        )
