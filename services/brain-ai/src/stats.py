from __future__ import annotations

import os
from datetime import datetime
from functools import lru_cache
from pathlib import Path

import psycopg
from pydantic import BaseModel

# Where the analytics SQL lives. In a container the repo layout is gone, so the
# path is injected via QUERIES_DIR (the image sets it to /app/queries). For
# local dev it falls back to the repo root: services/brain-ai/src -> parents[3].
_QUERIES_ENV = os.environ.get("QUERIES_DIR")
QUERIES_DIR = (
    Path(_QUERIES_ENV)
    if _QUERIES_ENV
    else Path(__file__).resolve().parents[3] / "queries"
)


@lru_cache(maxsize=None)
def _load(name: str) -> str:
    return (QUERIES_DIR / f"{name}.sql").read_text(encoding="utf-8")


class TypeCount(BaseModel):
    type: str
    count: int


class SourceCount(BaseModel):
    source: str
    count: int


class StaleItem(BaseModel):
    id: str
    source: str
    type: str
    label: str
    updated_at: datetime


class StatsResponse(BaseModel):
    by_type: list[TypeCount]
    by_source: list[SourceCount]
    stale_items: list[StaleItem]


class RecentNode(BaseModel):
    id: str
    source: str
    type: str
    label: str
    created_at: datetime


def get_stats(
    db_url: str, stale_days: int = 14, stale_limit: int = 100
) -> StatsResponse:
    with psycopg.connect(db_url) as conn:
        type_rows = conn.execute(_load("nodes_by_type")).fetchall()
        source_rows = conn.execute(_load("nodes_by_source")).fetchall()
        stale_rows = conn.execute(
            _load("stale_items"), (stale_days, stale_limit)
        ).fetchall()

    return StatsResponse(
        by_type=[TypeCount(type=str(r[0]), count=int(r[1])) for r in type_rows],
        by_source=[SourceCount(source=str(r[0]), count=int(r[1])) for r in source_rows],
        stale_items=[
            StaleItem(
                id=str(r[0]),
                source=str(r[1]),
                type=str(r[2]),
                label=str(r[3]),
                updated_at=r[4],
            )
            for r in stale_rows
        ],
    )


def get_recent(db_url: str, limit: int = 20) -> list[RecentNode]:
    with psycopg.connect(db_url) as conn:
        rows = conn.execute(_load("recent_nodes"), (limit,)).fetchall()

    return [
        RecentNode(
            id=str(r[0]),
            source=str(r[1]),
            type=str(r[2]),
            label=str(r[3]),
            created_at=r[4],
        )
        for r in rows
    ]
