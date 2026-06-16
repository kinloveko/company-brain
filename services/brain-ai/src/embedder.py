from __future__ import annotations

from typing import ClassVar, Protocol

import voyageai
from pydantic import BaseModel


class Embedder(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]: ...


class _EmbedResponse(BaseModel):
    embeddings: list[list[float]]


class VoyageEmbedder:
    MODEL: ClassVar[str] = "voyage-3"
    BATCH_SIZE: ClassVar[int] = 50

    def __init__(self, api_key: str) -> None:
        self._client = voyageai.Client(api_key=api_key)

    def embed(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []

        results: list[list[float]] = []
        for i in range(0, len(texts), self.BATCH_SIZE):
            batch = texts[i : i + self.BATCH_SIZE]
            raw = self._client.embed(batch, model=self.MODEL)
            validated = _EmbedResponse(embeddings=raw.embeddings)
            results.extend(validated.embeddings)

        return results
