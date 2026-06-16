from __future__ import annotations

import voyageai
from pydantic import BaseModel

from src.env import settings

BATCH_SIZE = 50
_MODEL = "voyage-large-2"


class _EmbedResponse(BaseModel):
    embeddings: list[list[float]]


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []

    client = voyageai.Client(api_key=settings.VOYAGE_API_KEY)
    results: list[list[float]] = []

    for i in range(0, len(texts), BATCH_SIZE):
        batch = texts[i : i + BATCH_SIZE]
        raw = client.embed(batch, model=_MODEL)
        validated = _EmbedResponse(embeddings=raw.embeddings)
        results.extend(validated.embeddings)

    return results
