from __future__ import annotations

import random
import time
from typing import ClassVar, Protocol

import voyageai
import voyageai.error
from pydantic import BaseModel

_BASE_DELAY = 1.0
_MAX_ATTEMPTS = 3
_RETRYABLE_EMBED: tuple[type[Exception], ...] = (
    voyageai.error.RateLimitError,
    voyageai.error.ServiceUnavailableError,
    voyageai.error.Timeout,
    voyageai.error.APIConnectionError,
)


class Embedder(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]: ...


class _EmbedResponse(BaseModel):
    embeddings: list[list[float]]


class EmbedBusyError(Exception):
    """Voyage embedder overloaded after all retry attempts."""


class VoyageEmbedder:
    MODEL: ClassVar[str] = "voyage-3"
    BATCH_SIZE: ClassVar[int] = 50

    def __init__(self, api_key: str) -> None:
        self._client = voyageai.Client(api_key=api_key)

    def _embed_batch(self, batch: list[str]) -> list[list[float]]:
        for attempt in range(_MAX_ATTEMPTS):
            try:
                raw = self._client.embed(batch, model=self.MODEL)
                return _EmbedResponse(embeddings=raw.embeddings).embeddings
            except _RETRYABLE_EMBED as exc:
                if attempt < _MAX_ATTEMPTS - 1:
                    delay = _BASE_DELAY * (2**attempt) + random.uniform(0, 1)
                    time.sleep(delay)
                else:
                    raise EmbedBusyError("Embedder overloaded after retries") from exc
        raise EmbedBusyError("Embedder overloaded after retries")

    def embed(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        results: list[list[float]] = []
        for i in range(0, len(texts), self.BATCH_SIZE):
            batch = texts[i : i + self.BATCH_SIZE]
            results.extend(self._embed_batch(batch))
        return results
