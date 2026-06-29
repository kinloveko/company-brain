from __future__ import annotations

import psycopg
import structlog
from pydantic import BaseModel, Field

from src.embedder import Embedder
from src.env import settings

log: structlog.BoundLogger = structlog.get_logger()


class EntityNode(BaseModel):
    id: str
    source: str
    type: str
    label: str


class FullNode(EntityNode):
    properties: dict[str, object] = Field(default_factory=dict)


class EntityRelationship(BaseModel):
    from_label: str
    relation: str
    to_label: str


class EntityContext(BaseModel):
    found: bool
    node: FullNode | None = None
    neighbors: list[EntityNode] = Field(default_factory=list)
    relationships: list[EntityRelationship] = Field(default_factory=list)


class PersonRef(BaseModel):
    id: str
    label: str
    source: str
    external_id: str


class PersonRank(BaseModel):
    # score is the SUM of above-threshold cosine similarities of the person's
    # connected tickets to the query — content relevance, not raw count.
    person: PersonRef
    score: float
    via: list[str]


def _like_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def get_entity_context(name: str, db_url: str) -> EntityContext:
    with psycopg.connect(db_url) as conn:
        row = conn.execute(
            """
            SELECT id, source, type, label, properties
            FROM nodes
            WHERE label ILIKE %s
            ORDER BY (lower(label) = lower(%s)) DESC, length(label) ASC
            LIMIT 1
            """,
            (f"%{_like_escape(name)}%", name),
        ).fetchone()

        if row is None:
            log.info("graph.entity_not_found", name=name)
            return EntityContext(found=False)

        node_id = str(row[0])
        node = FullNode(
            id=node_id,
            source=str(row[1]),
            type=str(row[2]),
            label=str(row[3]),
            properties=row[4] if isinstance(row[4], dict) else {},
        )

        edge_rows = conn.execute(
            """
            SELECT
                e.type,
                CASE WHEN e.from_id = %s THEN 'out' ELSE 'in' END AS direction,
                n.id, n.source, n.type, n.label
            FROM edges e
            JOIN nodes n
                ON n.id = (CASE WHEN e.from_id = %s THEN e.to_id ELSE e.from_id END)
            WHERE e.from_id = %s OR e.to_id = %s
            """,
            (node_id, node_id, node_id, node_id),
        ).fetchall()

    neighbors: list[EntityNode] = []
    relationships: list[EntityRelationship] = []
    for relation, direction, nid, nsource, ntype, nlabel in edge_rows:
        neighbors.append(
            EntityNode(
                id=str(nid), source=str(nsource), type=str(ntype), label=str(nlabel)
            )
        )
        if direction == "out":
            relationships.append(
                EntityRelationship(
                    from_label=node.label, relation=str(relation), to_label=str(nlabel)
                )
            )
        else:
            relationships.append(
                EntityRelationship(
                    from_label=str(nlabel), relation=str(relation), to_label=node.label
                )
            )

    return EntityContext(
        found=True, node=node, neighbors=neighbors, relationships=relationships
    )


def _weight_for(edge_type: str) -> float:
    weights = {
        "resolved_by": settings.WHO_KNOWS_WEIGHT_RESOLVED_BY,
        "authored": settings.WHO_KNOWS_WEIGHT_AUTHORED,
        "reviewed": settings.WHO_KNOWS_WEIGHT_REVIEWED,
    }
    return weights.get(edge_type, 1.0)


def who_knows_about(
    topic: str,
    embedder: Embedder,
    db_url: str,
    limit: int = 5,
    relation: str | None = None,
    relevance_threshold: float | None = None,
) -> list[PersonRank]:
    """Rank people by the content relevance of their connected tickets.

    For each person, sum the cosine similarities (to the query) of their
    connected tickets that clear ``relevance_threshold``, weighted by edge type.
    Closeness drives the ranking; count is only a tiebreaker.
    ``relation`` restricts the edge type (e.g. ``"resolved_by"``).
    """
    threshold = (
        relevance_threshold
        if relevance_threshold is not None
        else settings.WHO_KNOWS_RELEVANCE_THRESHOLD
    )
    vecs = embedder.embed([topic])
    if not vecs:
        return []
    vector_str = "[" + ",".join(str(v) for v in vecs[0]) + "]"

    # Optional edge-type filter. Parameterised — never interpolated.
    relation_clause = "AND e.type = %s" if relation is not None else ""
    base_params: tuple[object, ...] = (vector_str, threshold)
    params = (*base_params, relation) if relation is not None else base_params

    with psycopg.connect(db_url) as conn:
        rows = conn.execute(
            f"""
            WITH q AS (SELECT %s::vector AS v)
            SELECT p.id, p.label, p.source, p.external_id,
                   n.id AS via_id, n.label AS via_label,
                   e.type AS edge_type,
                   1 - (n.embedding <=> q.v) AS sim
            FROM edges e
            CROSS JOIN q
            JOIN nodes p
                ON (p.id = e.from_id OR p.id = e.to_id) AND p.type = 'person'
            JOIN nodes n
                ON n.id = (CASE WHEN e.from_id = p.id THEN e.to_id ELSE e.from_id END)
            WHERE n.embedding IS NOT NULL
                AND (1 - (n.embedding <=> q.v)) >= %s
                {relation_clause}
            """,
            params,
        ).fetchall()

    order: list[str] = []
    refs: dict[str, PersonRef] = {}
    seen_via: dict[str, set[str]] = {}
    scores: dict[str, float] = {}
    via_labels: dict[str, list[str]] = {}
    for (
        pid_raw,
        plabel,
        psource,
        pexternal_id,
        via_id_raw,
        via_label,
        edge_type,
        sim,
    ) in rows:
        pid = str(pid_raw)
        via_id = str(via_id_raw)
        if pid not in seen_via:
            order.append(pid)
            refs[pid] = PersonRef(
                id=pid,
                label=str(plabel),
                source=str(psource),
                external_id=str(pexternal_id),
            )
            seen_via[pid] = set()
            scores[pid] = 0.0
            via_labels[pid] = []
        # A node can connect via several edges; count each contributing node once.
        if via_id not in seen_via[pid]:
            seen_via[pid].add(via_id)
            scores[pid] += float(sim) * _weight_for(str(edge_type))
            via_labels[pid].append(str(via_label))

    ranked = [
        PersonRank(
            person=refs[pid],
            score=round(scores[pid], 4),
            via=via_labels[pid],
        )
        for pid in order
    ]
    ranked.sort(key=lambda r: (-r.score, r.person.label))
    return ranked[:limit]
