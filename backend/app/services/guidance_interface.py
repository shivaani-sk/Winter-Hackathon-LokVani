"""Clean integration interface for Person 3's guidance & verified dataset module.

Person 3 owns document processing, guidance logic, and the verified public-service
dataset. Person 2's AI pipeline calls `GuidanceProvider.lookup()` to retrieve
verified context before generating a response.
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class GuidanceSource:
    """Metadata for a verified public-service document or dataset entry."""

    title: str
    category: str
    verified: bool = True
    url: str = ""


@dataclass(frozen=True)
class GuidanceResult:
    """Context returned by Person 3's guidance module."""

    context_text: str = ""
    sources: list[GuidanceSource] = field(default_factory=list)
    intent: str | None = None
    intro: str = ""
    language: str = "en"
    guidance: dict[str, list[str]] | None = None
    verified: bool = False


class GuidanceProvider(ABC):
    """Abstract interface that Person 3's guidance engine will implement."""

    @abstractmethod
    async def lookup(
        self,
        query: str,
        language: str = "en",
        metadata: dict[str, Any] | None = None,
    ) -> GuidanceResult:
        """Retrieve verified public-service guidance context for a user query."""
