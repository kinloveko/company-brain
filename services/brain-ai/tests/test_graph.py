from __future__ import annotations

import uuid
from unittest.mock import MagicMock, patch

from src.graph import get_entity_context, who_knows_about


def _node_row(
    node_id: str,
    source: str = "jira",
    node_type: str = "issue",
    label: str = "Brain:Ticket for queue",
    properties: dict[str, object] | None = None,
) -> tuple[object, ...]:
    return (node_id, source, node_type, label, properties or {"key": "KAN-7"})


def test_entity_not_found_returns_found_false() -> None:
    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchone.return_value = None

        result = get_entity_context("nonexistent", "postgresql://test")

    assert result.found is False
    assert result.node is None
    assert result.neighbors == []
    assert result.relationships == []


def test_entity_found_with_neighbors_and_directions() -> None:
    node_id = str(uuid.uuid4())
    person_id = str(uuid.uuid4())

    node_exec = MagicMock()
    node_exec.fetchone.return_value = _node_row(node_id)
    edge_exec = MagicMock()
    # outgoing edge: ticket --reported_by--> Kenneth
    edge_exec.fetchall.return_value = [
        ("reported_by", "out", person_id, "jira", "person", "Kenneth Dela Cruz"),
    ]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.side_effect = [node_exec, edge_exec]

        result = get_entity_context("Brain:Ticket for queue", "postgresql://test")

    assert result.found is True
    assert result.node is not None
    assert result.node.id == node_id
    assert result.node.properties == {"key": "KAN-7"}
    assert len(result.neighbors) == 1
    assert result.neighbors[0].label == "Kenneth Dela Cruz"
    rel = result.relationships[0]
    assert rel.from_label == "Brain:Ticket for queue"
    assert rel.relation == "reported_by"
    assert rel.to_label == "Kenneth Dela Cruz"


def test_entity_incoming_edge_orients_relationship() -> None:
    node_id = str(uuid.uuid4())
    other_id = str(uuid.uuid4())

    node_exec = MagicMock()
    node_exec.fetchone.return_value = _node_row(
        node_id, source="jira", node_type="person", label="Kenneth Dela Cruz"
    )
    edge_exec = MagicMock()
    # incoming edge: ticket --reported_by--> Kenneth (Kenneth is the 'to')
    edge_exec.fetchall.return_value = [
        ("reported_by", "in", other_id, "jira", "issue", "Testing ticket"),
    ]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.side_effect = [node_exec, edge_exec]

        result = get_entity_context("Kenneth Dela Cruz", "postgresql://test")

    rel = result.relationships[0]
    assert rel.from_label == "Testing ticket"
    assert rel.relation == "reported_by"
    assert rel.to_label == "Kenneth Dela Cruz"


def _who_rows(
    person_id: str,
    triples: list[tuple[str, str, float]],
    source: str = "jira",
    external_id: str = "acc-1",
    edge_type: str = "resolved_by",
) -> list[tuple[object, ...]]:
    # row: (person_id, label, source, external_id, via_id, via_label, edge_type, sim)
    return [
        (
            person_id,
            "Kenneth Dela Cruz",
            source,
            external_id,
            vid,
            vlabel,
            edge_type,
            sim,
        )
        for vid, vlabel, sim in triples
    ]


def test_who_knows_score_is_sum_of_similarities() -> None:
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]
    person_id = str(uuid.uuid4())
    via1, via2 = str(uuid.uuid4()), str(uuid.uuid4())

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = _who_rows(
            person_id,
            [(via1, "Testing ticket", 0.6), (via2, "Brain:Ticket for queue", 0.5)],
        )

        result = who_knows_about("queue", embedder, "postgresql://test")

    assert len(result) == 1
    assert result[0].person.label == "Kenneth Dela Cruz"
    assert result[0].person.source == "jira"
    assert result[0].person.external_id == "acc-1"
    # SUM of the two similarities, not the count.
    assert result[0].score == 1.1
    assert set(result[0].via) == {"Testing ticket", "Brain:Ticket for queue"}


def test_who_knows_focused_beats_volume_after_threshold() -> None:
    # The bug, at the unit boundary: the SQL threshold has already dropped the
    # high-volume resolver's loosely-related tickets, so only one grazing ticket
    # survives for them. The focused resolver's two close tickets win on summed
    # relevance even though, by raw count pre-filter, volume had more.
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]
    focused, volume = str(uuid.uuid4()), str(uuid.uuid4())
    rows = [
        (
            focused,
            "Focused",
            "jira",
            "acc-f",
            str(uuid.uuid4()),
            "T1",
            "resolved_by",
            0.72,
        ),
        (
            focused,
            "Focused",
            "jira",
            "acc-f",
            str(uuid.uuid4()),
            "T2",
            "resolved_by",
            0.61,
        ),
        # volume's loose tickets were filtered out by the SQL threshold; only
        # one grazing ticket remains.
        (
            volume,
            "Volume",
            "jira",
            "acc-v",
            str(uuid.uuid4()),
            "L1",
            "resolved_by",
            0.41,
        ),
    ]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = rows

        result = who_knows_about("topic", embedder, "postgresql://test")

    assert [r.person.label for r in result] == ["Focused", "Volume"]
    assert result[0].score == 1.33
    assert result[1].score == 0.41


def test_who_knows_relation_filter_passed_to_query() -> None:
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = []

        who_knows_about(
            "billing", embedder, "postgresql://test", relation="resolved_by"
        )

    sql, params = conn.execute.call_args.args
    assert "AND e.type = %s" in sql
    assert params[-1] == "resolved_by"


def test_who_knows_no_relation_omits_type_filter() -> None:
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = []

        who_knows_about("billing", embedder, "postgresql://test")

    sql, params = conn.execute.call_args.args
    assert "AND e.type = %s" not in sql
    assert len(params) == 2


def test_who_knows_empty_returns_empty_list() -> None:
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = []

        result = who_knows_about("nothing relevant", embedder, "postgresql://test")

    assert result == []


def test_who_knows_dedupes_via_and_ranks_by_score() -> None:
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]
    alice, bob = str(uuid.uuid4()), str(uuid.uuid4())
    via1, via2 = str(uuid.uuid4()), str(uuid.uuid4())
    rows = [
        (alice, "Alice", "jira", "acc-a", via1, "Ticket A", "resolved_by", 0.5),
        # duplicate via — must not double-count
        (alice, "Alice", "jira", "acc-a", via1, "Ticket A", "resolved_by", 0.5),
        (alice, "Alice", "jira", "acc-a", via2, "Ticket B", "resolved_by", 0.5),
        (bob, "Bob", "jira", "acc-b", via1, "Ticket A", "resolved_by", 0.5),
    ]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = rows

        result = who_knows_about("ticket", embedder, "postgresql://test", limit=5)

    assert [r.person.label for r in result] == ["Alice", "Bob"]
    assert result[0].score == 1.0  # two unique tickets, 0.5 each
    assert result[1].score == 0.5


def test_who_knows_respects_limit() -> None:
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]
    rows = []
    for i in range(4):
        pid = str(uuid.uuid4())
        rows.append(
            (
                pid,
                f"Person {i}",
                "jira",
                f"acc-{i}",
                str(uuid.uuid4()),
                "Ticket",
                "resolved_by",
                0.5,
            )
        )

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = rows

        result = who_knows_about("x", embedder, "postgresql://test", limit=2)

    assert len(result) == 2


def test_who_knows_edge_weight_resolved_by_outscores_reviewed_at_equal_sim() -> None:
    # Regression: resolved_by (weight=1.0) must outscore reviewed (weight=0.4)
    # when both connections have identical cosine similarity to the query.
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]
    alice, bob = str(uuid.uuid4()), str(uuid.uuid4())
    via_a, via_b = str(uuid.uuid4()), str(uuid.uuid4())
    rows = [
        (alice, "Alice", "github", "acc-a", via_a, "PR #1", "resolved_by", 0.6),
        (bob, "Bob", "github", "acc-b", via_b, "PR #2", "reviewed", 0.6),
    ]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = rows

        result = who_knows_about("auth bug", embedder, "postgresql://test")

    assert len(result) == 2
    assert result[0].person.label == "Alice"
    assert result[1].person.label == "Bob"
    # resolved_by weight=1.0: score = round(0.6 * 1.0, 4) = 0.6
    # reviewed weight=0.4:   score = round(0.6 * 0.4, 4) = 0.24
    assert result[0].score == 0.6
    assert result[1].score == 0.24
    assert result[0].score > result[1].score


def test_who_knows_authored_weight_between_resolved_by_and_reviewed() -> None:
    # authored (weight=0.7) should score between resolved_by (1.0) and reviewed (0.4).
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]
    alice, bob, carol = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    rows = [
        (
            alice,
            "Alice",
            "github",
            "acc-a",
            str(uuid.uuid4()),
            "PR #1",
            "resolved_by",
            0.6,
        ),
        (bob, "Bob", "github", "acc-b", str(uuid.uuid4()), "PR #2", "authored", 0.6),
        (
            carol,
            "Carol",
            "github",
            "acc-c",
            str(uuid.uuid4()),
            "PR #3",
            "reviewed",
            0.6,
        ),
    ]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = rows

        result = who_knows_about("feature work", embedder, "postgresql://test")

    assert len(result) == 3
    labels = [r.person.label for r in result]
    assert labels == ["Alice", "Bob", "Carol"]
    # scores: 0.6, 0.42, 0.24
    assert result[0].score == 0.6
    assert result[1].score == round(0.6 * 0.7, 4)
    assert result[2].score == round(0.6 * 0.4, 4)
    assert result[0].score > result[1].score > result[2].score


def test_who_knows_unknown_edge_type_defaults_to_weight_1() -> None:
    # Future edge types not in the weight map should default to weight 1.0,
    # preserving backward-compat behaviour.
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]
    pid = str(uuid.uuid4())
    rows = [
        (
            pid,
            "Alice",
            "github",
            "acc-a",
            str(uuid.uuid4()),
            "Some node",
            "assigned_to",
            0.5,
        ),
    ]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = rows

        result = who_knows_about("topic", embedder, "postgresql://test")

    assert len(result) == 1
    # default weight 1.0 → score = round(0.5 * 1.0, 4) = 0.5
    assert result[0].score == 0.5
