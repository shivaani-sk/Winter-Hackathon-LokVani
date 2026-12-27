# backend/app/errors.py  (Person 2; Person 3 may import AppError)
"""One error shape for the whole API, so the frontend handles errors one way."""
import time


class AppError(Exception):
    def __init__(self, code: str, message: str, status: int = 400, retryable: bool = False):
        super().__init__(message)
        self.code, self.message, self.status, self.retryable = code, message, status, retryable

    def body(self) -> dict:
        return {"success": False, "error": {
            "code": self.code, "message": self.message, "retryable": self.retryable}}


def credits_exhausted(provider: str) -> AppError:
    return AppError("credits_exhausted",
                    f"The free {provider} limit is used up. Please try again later.", 503)


def rate_limited() -> AppError:
    return AppError("rate_limited", "Too many requests. Wait a minute and try again.", 429, True)


def not_configured(provider: str) -> AppError:
    return AppError("service_not_configured",
                    f"{provider} is not set up correctly on the server.", 503)


def upstream(provider: str) -> AppError:
    return AppError("upstream_error", f"{provider} did not respond correctly.", 502, True)


class Breaker:
    """After a provider reports 'out of credits', stop calling it for a while."""

    def __init__(self) -> None:
        self._until = 0.0

    def trip(self, seconds: int) -> None:
        self._until = time.monotonic() + seconds

    def reset(self) -> None:
        self._until = 0.0

    @property
    def is_open(self) -> bool:
        return time.monotonic() < self._until
