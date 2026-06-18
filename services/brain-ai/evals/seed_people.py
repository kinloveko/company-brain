"""Seed two synthetic experts and their resolved tickets for who_knows_about evals.

Proves the ranking can discriminate: "Billing Bot" resolves billing-themed
tickets, "Auth Bot" resolves auth-themed tickets. Ticket nodes are embedded
(real Voyage call) so semantic search can find them.

All seeded rows carry properties.seed = true, so --clean removes only them.

Run from services/brain-ai/:
    python -m evals.seed_people            # seed (idempotent)
    python -m evals.seed_people --clean    # remove only seeded rows
"""

from __future__ import annotations

import argparse
import json

import psycopg

from src.embedder import VoyageEmbedder
from src.env import settings

_PERSONS: list[dict[str, str]] = [
    {"external_id": "seed-person-billing", "label": "Billing Bot"},
    {"external_id": "seed-person-auth", "label": "Auth Bot"},
    # Imbalanced-volume scenario: Volume Val has many loosely-related tickets,
    # Focus Fred has fewer tickets tightly-related to one topic (kubernetes).
    {"external_id": "seed-person-volume", "label": "Volume Val"},
    {"external_id": "seed-person-focus", "label": "Focus Fred"},
]

# Ticket text is what gets embedded — themed wording so semantic search
# clusters each set near its topic. resolver maps to a person external_id.
_TICKETS: list[dict[str, str]] = [
    {
        "external_id": "seed-billing-1",
        "label": "Invoice total incorrect on monthly statement",
        "text": "Billing invoice total wrong on the customer's monthly statement, overcharged amount",
        "resolver": "seed-person-billing",
    },
    {
        "external_id": "seed-billing-2",
        "label": "Refund not issued after cancellation",
        "text": "Payment refund was not issued to the customer after they cancelled their subscription",
        "resolver": "seed-person-billing",
    },
    {
        "external_id": "seed-billing-3",
        "label": "Credit card payment declined at checkout",
        "text": "Credit card payment declined at checkout, billing charge failed for the customer",
        "resolver": "seed-person-billing",
    },
    {
        "external_id": "seed-auth-1",
        "label": "Login fails with valid credentials",
        "text": "User login fails even with valid credentials, authentication rejected at sign in",
        "resolver": "seed-person-auth",
    },
    {
        "external_id": "seed-auth-2",
        "label": "OAuth session token expires too early",
        "text": "OAuth session token expires far too early, forcing repeated re-authentication",
        "resolver": "seed-person-auth",
    },
    {
        "external_id": "seed-auth-3",
        "label": "Password reset email never delivered",
        "text": "Password reset email never delivered, user locked out of their account login",
        "resolver": "seed-person-auth",
    },
    # Volume Val: 4 loosely-related tickets, none about kubernetes. None should
    # clear the relevance threshold for a kubernetes query, so Val scores ~0.
    {
        "external_id": "seed-volume-1",
        "label": "Update the onboarding documentation",
        "text": "Update the onboarding documentation for new hires in the handbook",
        "resolver": "seed-person-volume",
    },
    {
        "external_id": "seed-volume-2",
        "label": "Rename the marketing landing page button",
        "text": "Rename the call to action button on the marketing landing page",
        "resolver": "seed-person-volume",
    },
    {
        "external_id": "seed-volume-3",
        "label": "Schedule the quarterly team offsite",
        "text": "Schedule and book the venue for the quarterly team offsite event",
        "resolver": "seed-person-volume",
    },
    {
        "external_id": "seed-volume-4",
        "label": "Translate the help center into Spanish",
        "text": "Translate the help center articles into Spanish for localization",
        "resolver": "seed-person-volume",
    },
    # Focus Fred: 2 tickets tightly-related to kubernetes pod crashes.
    {
        "external_id": "seed-focus-1",
        "label": "Kubernetes pod crashlooping on deploy",
        "text": "Kubernetes pod is crashlooping on deploy, container restarts repeatedly in the cluster",
        "resolver": "seed-person-focus",
    },
    {
        "external_id": "seed-focus-2",
        "label": "Pod OOMKilled in the production cluster",
        "text": "Kubernetes pod OOMKilled in the production cluster, container exceeded memory limit",
        "resolver": "seed-person-focus",
    },
]

_SOURCE = "eval-seed"


def _clean(conn: psycopg.Connection) -> int:
    cur = conn.execute("DELETE FROM nodes WHERE properties->>'seed' = 'true'")
    return cur.rowcount


def _seed(conn: psycopg.Connection) -> None:
    # Persons: no embedding — who_knows_about matches ticket embeddings, then
    # joins to persons via edges. Persons are never match candidates.
    person_ids: dict[str, str] = {}
    for person in _PERSONS:
        row = conn.execute(
            """
            INSERT INTO nodes (source, external_id, type, label, properties)
            VALUES (%s, %s, 'person', %s, %s::jsonb)
            ON CONFLICT (source, external_id) DO UPDATE
              SET label = EXCLUDED.label,
                  properties = EXCLUDED.properties,
                  updated_at = now()
            RETURNING id
            """,
            (
                _SOURCE,
                person["external_id"],
                person["label"],
                json.dumps({"seed": True}),
            ),
        ).fetchone()
        assert row is not None
        person_ids[person["external_id"]] = str(row[0])

    embedder = VoyageEmbedder(settings.VOYAGE_API_KEY)
    embeddings = embedder.embed([t["text"] for t in _TICKETS])

    for ticket, emb in zip(_TICKETS, embeddings):
        vec = "[" + ",".join(str(x) for x in emb) + "]"
        row = conn.execute(
            """
            INSERT INTO nodes (source, external_id, type, label, properties, embedding)
            VALUES (%s, %s, 'issue', %s, %s::jsonb, %s::vector)
            ON CONFLICT (source, external_id) DO UPDATE
              SET label = EXCLUDED.label,
                  properties = EXCLUDED.properties,
                  embedding = EXCLUDED.embedding,
                  updated_at = now()
            RETURNING id
            """,
            (
                _SOURCE,
                ticket["external_id"],
                ticket["label"],
                json.dumps({"seed": True, "theme_text": ticket["text"]}),
                vec,
            ),
        ).fetchone()
        assert row is not None
        ticket_id = str(row[0])
        resolver_id = person_ids[ticket["resolver"]]
        conn.execute(
            """
            INSERT INTO edges (from_id, to_id, type)
            VALUES (%s, %s, 'resolved_by')
            ON CONFLICT (from_id, to_id, type) DO NOTHING
            """,
            (ticket_id, resolver_id),
        )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--clean", action="store_true", help="delete only seeded rows")
    args = parser.parse_args()

    with psycopg.connect(settings.DATABASE_URL) as conn:
        if args.clean:
            deleted = _clean(conn)
            conn.commit()
            print(f"Removed {deleted} seeded node(s) (edges cascaded).")
            return
        _seed(conn)
        conn.commit()
        print(f"Seeded {len(_PERSONS)} persons and {len(_TICKETS)} tickets.")


if __name__ == "__main__":
    main()
