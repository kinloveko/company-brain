from __future__ import annotations

import psycopg
import structlog

from src.embedder import Embedder

log: structlog.BoundLogger = structlog.get_logger()


def node_text(label: str, properties: dict[str, object]) -> str:
    """Text fed to the embedder for a node: label plus body when present."""
    body = properties.get("body")
    if isinstance(body, str) and body.strip():
        return f"{label} {body}"
    return label


def embed_nodes(
    node_ids: list[str] | None,
    embedder: Embedder,
    db_url: str,
) -> int:
    """Embed nodes and store the vectors.

    ``node_ids=None`` embeds every node with a NULL embedding (bulk backfill).
    A list embeds exactly those ids regardless of current embedding — a node's
    content may have changed on update, so re-embedding is correct.
    Returns the number of nodes embedded.
    """
    with psycopg.connect(db_url) as conn:
        if node_ids is None:
            rows = conn.execute(
                "SELECT id, label, properties FROM nodes "
                "WHERE embedding IS NULL ORDER BY created_at"
            ).fetchall()
        else:
            if not node_ids:
                return 0
            rows = conn.execute(
                "SELECT id, label, properties FROM nodes WHERE id = ANY(%s)",
                (node_ids,),
            ).fetchall()

        if not rows:
            log.info("embed.nothing_to_do")
            return 0

        ids: list[str] = []
        texts: list[str] = []
        for row in rows:
            ids.append(str(row[0]))
            raw_props = row[2]
            props: dict[str, object] = raw_props if isinstance(raw_props, dict) else {}
            texts.append(node_text(str(row[1]), props))

        embeddings = embedder.embed(texts)

        for node_id, embedding in zip(ids, embeddings):
            vector_str = "[" + ",".join(str(v) for v in embedding) + "]"
            conn.execute(
                "UPDATE nodes SET embedding = %s::vector, updated_at = now() "
                "WHERE id = %s",
                (vector_str, node_id),
            )

        conn.commit()
        log.info("embed.done", count=len(ids))
        return len(ids)
