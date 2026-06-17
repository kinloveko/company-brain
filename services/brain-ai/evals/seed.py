"""Seed known eval fixtures into the graph for CI eval runs.

Inserts 4 representative nodes that the dataset.json questions reference.
Embeddings are generated via VoyageEmbedder so semantic search finds them.
Run from services/brain-ai/: python evals/seed.py
"""

from __future__ import annotations

import json

import psycopg

from src.embedder import VoyageEmbedder
from src.env import settings

# Each entry mirrors a real node the eval questions reference.
# Text is what gets embedded — descriptive enough for semantic retrieval.
# created_at matters for f13 (which came first: GitHub issue or KAN-7).
_NODES: list[dict[str, object]] = [
    {
        "source": "jira",
        "external_id": "KAN-6",
        "type": "issue",
        "label": "Testing ticket",
        "properties": {
            "key": "KAN-6",
            "status": "To Do",
            "priority": "Medium",
            "reporter": "Kenneth Dela Cruz",
        },
        "text": "Testing ticket Jira issue key KAN-6 reporter Kenneth Dela Cruz status To Do priority Medium",
        "created_at": "2024-01-02T10:00:00+00:00",
    },
    {
        "source": "jira",
        "external_id": "KAN-7",
        "type": "issue",
        "label": "Brain:Ticket for queue",
        "properties": {
            "key": "KAN-7",
            "status": "To Do",
            "priority": "Medium",
            "reporter": "Kenneth Dela Cruz",
        },
        "text": "Brain:Ticket for queue Jira issue key KAN-7 reporter Kenneth Dela Cruz status To Do priority Medium",
        "created_at": "2024-01-03T10:00:00+00:00",
    },
    {
        "source": "github",
        "external_id": "issue:6",
        "type": "issue",
        "label": "Brain with queue",
        "properties": {
            "number": "6",
            "state": "open",
        },
        # Created before KAN-7 — relevant to eval question f13
        "text": "Brain with queue GitHub issue number 6 state open",
        "created_at": "2024-01-01T10:00:00+00:00",
    },
    {
        "source": "gcal",
        "external_id": "brain-calendar-queue",
        "type": "event",
        "label": "Brain: Calendar queue",
        "properties": {},
        "text": "Brain: Calendar queue calendar event meeting about queue",
        "created_at": "2024-01-04T10:00:00+00:00",
    },
]


def main() -> None:
    embedder = VoyageEmbedder(settings.VOYAGE_API_KEY)
    texts = [str(n["text"]) for n in _NODES]
    embeddings = embedder.embed(texts)

    with psycopg.connect(settings.DATABASE_URL) as conn:
        with conn.cursor() as cur:
            for node, emb in zip(_NODES, embeddings):
                vec = "[" + ",".join(str(x) for x in emb) + "]"
                cur.execute(
                    """
                    INSERT INTO nodes
                      (source, external_id, type, label, properties, embedding, created_at)
                    VALUES
                      (%s, %s, %s, %s, %s::jsonb, %s::vector, %s::timestamptz)
                    ON CONFLICT (source, external_id) DO UPDATE
                      SET type       = EXCLUDED.type,
                          label      = EXCLUDED.label,
                          properties = EXCLUDED.properties,
                          embedding  = EXCLUDED.embedding,
                          updated_at = now()
                    """,
                    (
                        node["source"],
                        node["external_id"],
                        node["type"],
                        node["label"],
                        json.dumps(node["properties"]),
                        vec,
                        node["created_at"],
                    ),
                )
        conn.commit()
    print(f"Seeded {len(_NODES)} eval fixture nodes.")


if __name__ == "__main__":
    main()
