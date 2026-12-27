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


@dataclass(frozen=True)
class GuidanceResult:
    """Verified context returned by Person 3's guidance module."""

    context_text: str = ""
    sources: list[GuidanceSource] = field(default_factory=list)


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


class StubGuidanceProvider(GuidanceProvider):
    """Default lightweight stub used until Person 3 integrates the verified dataset."""

    async def lookup(
        self,
        query: str,
        language: str = "en",
        metadata: dict[str, Any] | None = None,
    ) -> GuidanceResult:
        lowered = query.lower()
        if "aadhaar" in lowered:
            return GuidanceResult(
                context_text="Aadhaar services are managed by UIDAI via myaadhaar.uidai.gov.in.",
                sources=[GuidanceSource(title="UIDAI Aadhaar Service Guide", category="identity")],
            )
        if "ration" in lowered:
            return GuidanceResult(
                context_text="Ration card services are managed under NFSA and state PDS portals.",
                sources=[GuidanceSource(title="NFSA Ration Card Portal Guide", category="welfare")],
            )
        if "pan" in lowered:
            return GuidanceResult(
                context_text="PAN card services are available through NSDL/Protean and UTIITSL portals.",
                sources=[GuidanceSource(title="Income Tax PAN Service Guide", category="taxation")],
            )
        return GuidanceResult(
            context_text="",
            sources=[GuidanceSource(title="LokVani Public Service Directory", category="general")],
        )
