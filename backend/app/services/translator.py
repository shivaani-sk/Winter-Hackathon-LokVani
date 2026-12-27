# backend/app/services/translator.py  (Person 2; Person 3 may import translate)
"""Google Cloud Translation (Basic, v2)."""
from collections import OrderedDict

import httpx

from app.config import settings
from app.errors import (AppError, Breaker, credits_exhausted, not_configured,
                        rate_limited, upstream)
from app.services import http, quota

URL = "https://translation.googleapis.com/language/translate/v2"
breaker = Breaker()
_cache: "OrderedDict[tuple, str]" = OrderedDict()  # repeats cost no characters
_CACHE_SIZE = 500


def _classify(response: httpx.Response) -> AppError:
    try:
        error = response.json()["error"]
        text = " ".join([error.get("message", "")]
                        + [e.get("reason", "") for e in error.get("errors", [])]).lower()
    except (ValueError, KeyError, TypeError, AttributeError):
        text = ""
    short_term = ("ratelimit", "rate limit", "per 100 seconds", "per minute")
    if any(s in text for s in short_term):
        return rate_limited()
    if any(s in text for s in ("quota", "dailylimit", "daily limit")) or response.status_code == 429:
        breaker.trip(3600)
        return credits_exhausted("translation")
    if response.status_code in (400, 401, 403) and any(
            s in text for s in ("api key", "billing", "disabled", "permission", "blocked", "forbidden")):
        return not_configured("Google Translation")
    return upstream("Google Translation")


def _batches(texts: list[str]):
    batch, size = [], 0
    for text in texts:
        if batch and (len(batch) == 100 or size + len(text) > 5000):
            yield batch
            batch, size = [], 0
        batch.append(text)
        size += len(text)
    if batch:
        yield batch


async def _call(batch: list[str], target: str, source: str | None) -> list[str]:
    chars = sum(len(t) for t in batch)
    if not quota.reserve(chars):
        raise credits_exhausted("translation")
    body = {"q": batch, "target": target, "format": "text"}
    if source:
        body["source"] = source
    try:
        async with http.client() as client:
            response = await client.post(
                URL, json=body, headers={"X-goog-api-key": settings.google_api_key})
        if response.status_code != 200:
            raise _classify(response)
        return [t["translatedText"] for t in response.json()["data"]["translations"]]
    except AppError:
        quota.refund(chars)
        raise
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        quota.refund(chars)
        raise upstream("Google Translation") from exc


async def translate(texts: list[str], target: str, source: str | None = None) -> list[str]:
    """Translate a list of strings. Raises AppError if it cannot."""
    if not texts or target == source:
        return list(texts)
    keys = [(source, target, t) for t in texts]
    found = {k: _cache[k] for k in keys if k in _cache}
    missing = list(dict.fromkeys(k[2] for k in keys if k not in found))
    if missing:
        if not settings.google_api_key:
            raise not_configured("Google Translation")
        if breaker.is_open:
            raise credits_exhausted("translation")
        translated: list[str] = []
        for batch in _batches(missing):
            translated += await _call(batch, target, source)
        for original, result in zip(missing, translated):
            found[(source, target, original)] = _cache[(source, target, original)] = result
        while len(_cache) > _CACHE_SIZE:
            _cache.popitem(last=False)
    return [found[k] for k in keys]
