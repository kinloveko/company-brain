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
    pairs: list[tuple[str, str]],
    source: str = "jira",
    external_id: str = "acc-1",
) -> list[tuple[object, ...]]:
    # row: (person_id, label, source, external_id, via_id, via_label)
    return [
        (person_id, "Kenneth Dela Cruz", source, external_id, vid, vlabel)
        for vid, vlabel in pairs
    ]


def test_who_knows_single_person_ranks_sensibly() -> None:
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]
    person_id = str(uuid.uuid4())
    via1, via2 = str(uuid.uuid4()), str(uuid.uuid4())

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = _who_rows(
            person_id,
            [(via1, "Testing ticket"), (via2, "Brain:Ticket for queue")],
        )

        result = who_knows_about("queue", embedder, "postgresql://test")

    assert len(result) == 1
    assert result[0].person.label == "Kenneth Dela Cruz"
    assert result[0].person.source == "jira"
    assert result[0].person.external_id == "acc-1"
    assert result[0].score == 2
    assert set(result[0].via) == {"Testing ticket", "Brain:Ticket for queue"}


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
        (alice, "Alice", "jira", "acc-a", via1, "Ticket A"),
        # duplicate via — must not double-count
        (alice, "Alice", "jira", "acc-a", via1, "Ticket A"),
        (alice, "Alice", "jira", "acc-a", via2, "Ticket B"),
        (bob, "Bob", "jira", "acc-b", via1, "Ticket A"),
    ]

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = rows

        result = who_knows_about("ticket", embedder, "postgresql://test", limit=5)

    assert [r.person.label for r in result] == ["Alice", "Bob"]
    assert result[0].score == 2
    assert result[1].score == 1


def test_who_knows_respects_limit() -> None:
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]
    rows = []
    for i in range(4):
        pid = str(uuid.uuid4())
        rows.append(
            (pid, f"Person {i}", "jira", f"acc-{i}", str(uuid.uuid4()), "Ticket")
        )

    with patch("src.graph.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = rows

        result = who_knows_about("x", embedder, "postgresql://test", limit=2)

    assert len(result) == 2
