from __future__ import annotations

import psycopg
from pydantic import BaseModel

from src.embedder import Embedder


class SearchResult(BaseModel):
    id: str
    source: str
    type: str
    label: str
    score: float
    properties: dict[str, object]


def search(
    query: str, top_k: int, embedder: Embedder, db_url: str
) -> list[SearchResult]:
    vecs = embedder.embed([query])
    vector_str = "[" + ",".join(str(v) for v in vecs[0]) + "]"

    with psycopg.connect(db_url) as conn:
        rows = conn.execute(
            """
            SELECT id, source, type, label, properties,
                   1 - (embedding <=> %s::vector) AS score
            FROM nodes
            WHERE embedding IS NOT NULL
            ORDER BY embedding <=> %s::vector
            LIMIT %s
            """,
            (vector_str, vector_str, top_k),
        ).fetchall()

    return [
        SearchResult(
            id=str(row[0]),
            source=str(row[1]),
            type=str(row[2]),
            label=str(row[3]),
            properties=row[4] if isinstance(row[4], dict) else {},
            score=float(row[5]),
        )
        for row in rows
    ]
