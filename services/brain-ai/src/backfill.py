from __future__ import annotations

import psycopg
import structlog

from src.embedder import VoyageEmbedder
from src.env import settings

log: structlog.BoundLogger = structlog.get_logger()


def _node_text(label: str, properties: dict[str, object]) -> str:
    body = properties.get("body")
    if isinstance(body, str) and body.strip():
        return f"{label} {body}"
    return label


def run() -> None:
    embedder = VoyageEmbedder(settings.VOYAGE_API_KEY)

    with psycopg.connect(settings.DATABASE_URL) as conn:
        rows = conn.execute(
            "SELECT id, label, properties FROM nodes WHERE embedding IS NULL ORDER BY created_at"
        ).fetchall()

        if not rows:
            log.info("backfill.nothing_to_do")
            return

        log.info("backfill.start", count=len(rows))

        ids: list[str] = []
        texts: list[str] = []
        for row in rows:
            node_id = str(row[0])
            label = str(row[1])
            raw_props = row[2]
            props: dict[str, object] = raw_props if isinstance(raw_props, dict) else {}
            ids.append(node_id)
            texts.append(_node_text(label, props))

        embeddings = embedder.embed(texts)

        for node_id, embedding in zip(ids, embeddings):
            vector_str = "[" + ",".join(str(v) for v in embedding) + "]"
            conn.execute(
                "UPDATE nodes SET embedding = %s::vector, updated_at = now() WHERE id = %s",
                (vector_str, node_id),
            )

        conn.commit()
        log.info("backfill.done", count=len(ids))


if __name__ == "__main__":
    run()
