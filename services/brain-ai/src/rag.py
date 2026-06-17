from __future__ import annotations

import random
import time
from datetime import datetime, timezone
from typing import Any, Callable, Protocol, TypeVar

import anthropic
import psycopg
import structlog
from pydantic import BaseModel, Field

from src.embedder import Embedder
from src.search import search

log: structlog.BoundLogger = structlog.get_logger()

_IDK = "I don't have enough information in the knowledge graph to answer that."
_BASE_DELAY = 1.0
_MAX_ATTEMPTS = 3
_RETRYABLE_LLM: tuple[type[Exception], ...] = (
    anthropic.RateLimitError,
    anthropic.OverloadedError,
    anthropic.APIConnectionError,
)
_T = TypeVar("_T")


class LLMBusyError(Exception):
    """LLM overloaded after all retry attempts."""


def _call_with_backoff(fn: Callable[[], _T], max_attempts: int = _MAX_ATTEMPTS) -> _T:
    for attempt in range(max_attempts):
        try:
            return fn()
        except _RETRYABLE_LLM as exc:
            if attempt < max_attempts - 1:
                delay = _BASE_DELAY * (2**attempt) + random.uniform(0, 1)
                log.warning(
                    "rag.llm_transient",
                    attempt=attempt,
                    error=type(exc).__name__,
                    delay=round(delay, 2),
                )
                time.sleep(delay)
            else:
                raise LLMBusyError("LLM overloaded after retries") from exc
    raise LLMBusyError("LLM overloaded after retries")


SYSTEM_PROMPT = (
    "You are Company Brain, a knowledge-graph assistant. Answer the question "
    "using ONLY the provided context nodes and relationships. If the context "
    "does not contain enough information, say you don't know — never invent "
    "facts, names, or relationships. In cited_node_ids, list the ids (the "
    "bracketed values) of the nodes you actually used; use an empty list if none."
)


class RawAnswer(BaseModel):
    answer: str
    cited_node_ids: list[str]


_PROP_KEYS = (
    "key",
    "status",
    "priority",
    "number",
    "state",
    "start",
    "end",
    "description",
    "body",
)


class ContextNode(BaseModel):
    id: str
    source: str
    type: str
    label: str
    properties: dict[str, object] = Field(default_factory=dict)
    created_at: datetime | None = None


class Relationship(BaseModel):
    from_label: str
    relation: str
    to_label: str


class KeyProperties(BaseModel):
    status: str | None = None
    priority: str | None = None
    key: str | None = None
    number: str | None = None


class SourceCitation(BaseModel):
    id: str
    label: str
    type: str
    source: str
    key_properties: KeyProperties


class AnswerResponse(BaseModel):
    answer: str
    sources: list[SourceCitation]


class LLMClient(Protocol):
    def answer(self, system: str, prompt: str) -> RawAnswer | None: ...


class AnthropicLLM:
    MODEL = "claude-opus-4-8"

    def __init__(self, api_key: str) -> None:
        self._client = anthropic.Anthropic(api_key=api_key)

    def answer(self, system: str, prompt: str) -> RawAnswer | None:
        response = _call_with_backoff(
            lambda: self._client.messages.parse(
                model=self.MODEL,
                max_tokens=8000,
                thinking={"type": "adaptive"},
                system=system,
                messages=[{"role": "user", "content": prompt}],
                output_format=RawAnswer,
            )
        )
        if response.stop_reason == "refusal":
            log.warning("rag.llm_refusal")
            return None
        return response.parsed_output


def _fetch_subgraph(
    conn: psycopg.Connection[Any], seed_ids: list[str]
) -> tuple[list[ContextNode], list[Relationship]]:
    reachable = conn.execute(
        """
        WITH RECURSIVE seed AS (
            SELECT unnest(%s::uuid[]) AS id
        ),
        reachable AS (
            SELECT s.id, 0 AS depth FROM seed s
            UNION
            SELECT
                CASE WHEN e.from_id = r.id THEN e.to_id ELSE e.from_id END,
                r.depth + 1
            FROM reachable r
            JOIN edges e ON e.from_id = r.id OR e.to_id = r.id
            WHERE r.depth < 2
        )
        SELECT DISTINCT id FROM reachable
        """,
        (seed_ids,),
    ).fetchall()

    ids = [str(row[0]) for row in reachable]
    if not ids:
        return [], []

    node_rows = conn.execute(
        "SELECT id, source, type, label, properties, created_at "
        "FROM nodes WHERE id = ANY(%s::uuid[])",
        (ids,),
    ).fetchall()
    nodes = [
        ContextNode(
            id=str(r[0]),
            source=str(r[1]),
            type=str(r[2]),
            label=str(r[3]),
            properties=r[4] if isinstance(r[4], dict) else {},
            created_at=r[5] if isinstance(r[5], datetime) else None,
        )
        for r in node_rows
    ]

    edge_rows = conn.execute(
        """
        SELECT a.label, e.type, b.label
        FROM edges e
        JOIN nodes a ON a.id = e.from_id
        JOIN nodes b ON b.id = e.to_id
        WHERE e.from_id = ANY(%s::uuid[]) AND e.to_id = ANY(%s::uuid[])
        """,
        (ids, ids),
    ).fetchall()
    rels = [
        Relationship(from_label=str(r[0]), relation=str(r[1]), to_label=str(r[2]))
        for r in edge_rows
    ]
    return nodes, rels


def _format_props(props: dict[str, object]) -> str:
    parts: list[str] = []
    for key in _PROP_KEYS:
        value = props.get(key)
        if value is None:
            continue
        text = str(value).strip()
        if not text:
            continue
        if len(text) > 200:
            text = text[:200] + "..."
        parts.append(f"{key}={text}")
    return ", ".join(parts)


def _format_created(created: datetime | None) -> str:
    if created is None:
        return ""
    ts = created.astimezone(timezone.utc) if created.tzinfo else created
    return ts.strftime("created %Y-%m-%d %H:%M UTC")


def _node_line(n: ContextNode) -> str:
    base = f"[{n.id}] ({n.source}/{n.type}) {n.label}"
    parts = [
        part
        for part in (_format_props(n.properties), _format_created(n.created_at))
        if part
    ]
    return f"{base} — {', '.join(parts)}" if parts else base


def _build_prompt(
    question: str, nodes: list[ContextNode], rels: list[Relationship]
) -> str:
    node_lines = "\n".join(_node_line(n) for n in nodes)
    rel_lines = (
        "\n".join(f"{r.from_label} --{r.relation}--> {r.to_label}" for r in rels)
        or "(none)"
    )
    return (
        f"Question: {question}\n\n"
        f"Context nodes:\n{node_lines}\n\n"
        f"Relationships:\n{rel_lines}"
    )


def _str_prop(val: object) -> str | None:
    if val is None:
        return None
    s = str(val).strip()
    return s if s else None


def answer(
    question: str,
    embedder: Embedder,
    llm: LLMClient,
    db_url: str,
    top_k: int = 5,
) -> AnswerResponse:
    seeds = search(question, top_k, embedder, db_url)
    if not seeds:
        log.info("rag.no_seeds")
        return AnswerResponse(answer=_IDK, sources=[])

    with psycopg.connect(db_url) as conn:
        nodes, rels = _fetch_subgraph(conn, [s.id for s in seeds])

    if not nodes:
        log.info("rag.empty_subgraph")
        return AnswerResponse(answer=_IDK, sources=[])

    raw = llm.answer(SYSTEM_PROMPT, _build_prompt(question, nodes, rels))
    if raw is None:
        return AnswerResponse(answer=_IDK, sources=[])

    by_id = {n.id: n for n in nodes}
    sources = [
        SourceCitation(
            id=cid,
            label=by_id[cid].label,
            type=by_id[cid].type,
            source=by_id[cid].source,
            key_properties=KeyProperties(
                status=_str_prop(by_id[cid].properties.get("status")),
                priority=_str_prop(by_id[cid].properties.get("priority")),
                key=_str_prop(by_id[cid].properties.get("key")),
                number=_str_prop(by_id[cid].properties.get("number")),
            ),
        )
        for cid in dict.fromkeys(raw.cited_node_ids)
        if cid in by_id
    ]
    return AnswerResponse(answer=raw.answer, sources=sources)
