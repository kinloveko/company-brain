from __future__ import annotations

import psycopg
import structlog
from pydantic import BaseModel, Field

from src.embedder import Embedder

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
    person: PersonRef
    score: int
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


def who_knows_about(
    topic: str,
    embedder: Embedder,
    db_url: str,
    limit: int = 5,
    top_k: int = 10,
    relation: str | None = None,
) -> list[PersonRank]:
    """Rank people connected to the topic's nearest nodes.

    When ``relation`` is given (e.g. ``"resolved_by"``), only edges of that
    type count — used by auto-triage to consider proven resolvers alone.
    """
    vecs = embedder.embed([topic])
    if not vecs:
        return []
    vector_str = "[" + ",".join(str(v) for v in vecs[0]) + "]"

    # Optional edge-type filter. Parameterised — never interpolated.
    relation_clause = "AND e.type = %s" if relation is not None else ""
    params: tuple[object, ...] = (
        (vector_str, top_k, relation) if relation is not None else (vector_str, top_k)
    )

    with psycopg.connect(db_url) as conn:
        rows = conn.execute(
            f"""
            WITH matched AS (
                SELECT id, label
                FROM nodes
                WHERE embedding IS NOT NULL
                ORDER BY embedding <=> %s::vector
                LIMIT %s
            )
            SELECT p.id, p.label, p.source, p.external_id,
                   m.id AS via_id, m.label AS via_label
            FROM matched m
            JOIN edges e ON e.from_id = m.id OR e.to_id = m.id
            JOIN nodes p
                ON p.id = (CASE WHEN e.from_id = m.id THEN e.to_id ELSE e.from_id END)
            WHERE p.type = 'person' {relation_clause}
            """,
            params,
        ).fetchall()

    order: list[str] = []
    refs: dict[str, PersonRef] = {}
    via_ids: dict[str, set[str]] = {}
    via_labels: dict[str, list[str]] = {}
    for pid_raw, plabel, psource, pexternal_id, via_id_raw, via_label in rows:
        pid = str(pid_raw)
        via_id = str(via_id_raw)
        if pid not in via_ids:
            order.append(pid)
            refs[pid] = PersonRef(
                id=pid,
                label=str(plabel),
                source=str(psource),
                external_id=str(pexternal_id),
            )
            via_ids[pid] = set()
            via_labels[pid] = []
        if via_id not in via_ids[pid]:
            via_ids[pid].add(via_id)
            via_labels[pid].append(str(via_label))

    ranked = [
        PersonRank(
            person=refs[pid],
            score=len(via_ids[pid]),
            via=via_labels[pid],
        )
        for pid in order
    ]
    ranked.sort(key=lambda r: (-r.score, r.person.label))
    return ranked[:limit]
