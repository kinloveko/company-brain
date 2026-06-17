from __future__ import annotations

import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

from src.stats import _load, get_recent, get_stats


def test_query_files_have_expected_placeholder_counts() -> None:
    # Guards against stray %s in SQL comments — psycopg counts those as real
    # placeholders, causing a parameter-count mismatch at runtime.
    assert _load("nodes_by_type").count("%s") == 0
    assert _load("nodes_by_source").count("%s") == 0
    assert _load("recent_nodes").count("%s") == 1
    assert _load("stale_items").count("%s") == 2


def test_get_stats_maps_aggregates_and_stale() -> None:
    type_exec = MagicMock()
    type_exec.fetchall.return_value = [("issue", 3), ("meeting", 2), ("person", 1)]
    source_exec = MagicMock()
    source_exec.fetchall.return_value = [("jira", 3), ("gcal", 2), ("github", 1)]
    stale_exec = MagicMock()
    stale_id = str(uuid.uuid4())
    stale_ts = datetime(2026, 5, 1, tzinfo=timezone.utc)
    stale_exec.fetchall.return_value = [
        (stale_id, "github", "issue", "Old issue", stale_ts),
    ]

    with patch("src.stats.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.side_effect = [type_exec, source_exec, stale_exec]

        result = get_stats("postgresql://test", stale_days=14)

    assert result.by_type[0].type == "issue"
    assert result.by_type[0].count == 3
    assert [s.source for s in result.by_source] == ["jira", "gcal", "github"]
    assert len(result.stale_items) == 1
    assert result.stale_items[0].id == stale_id
    assert result.stale_items[0].label == "Old issue"
    assert result.stale_items[0].updated_at == stale_ts


def test_get_stats_passes_stale_days_and_limit() -> None:
    empty = MagicMock()
    empty.fetchall.return_value = []

    with patch("src.stats.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.side_effect = [empty, empty, empty]

        get_stats("postgresql://test", stale_days=30, stale_limit=25)

    stale_call = conn.execute.call_args_list[2]
    assert stale_call.args[1] == (30, 25)


def test_get_stats_handles_empty_graph() -> None:
    empty = MagicMock()
    empty.fetchall.return_value = []

    with patch("src.stats.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.side_effect = [empty, empty, empty]

        result = get_stats("postgresql://test")

    assert result.by_type == []
    assert result.by_source == []
    assert result.stale_items == []


def test_get_recent_maps_rows_and_passes_limit() -> None:
    rows = [
        (
            str(uuid.uuid4()),
            "jira",
            "issue",
            "KAN-7",
            datetime(2026, 6, 16, tzinfo=timezone.utc),
        ),
        (
            str(uuid.uuid4()),
            "gcal",
            "meeting",
            "Standup",
            datetime(2026, 6, 15, tzinfo=timezone.utc),
        ),
    ]

    with patch("src.stats.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = rows

        result = get_recent("postgresql://test", limit=5)

    assert len(result) == 2
    assert result[0].label == "KAN-7"
    assert result[1].type == "meeting"
    assert conn.execute.call_args.args[1] == (5,)


def test_get_recent_empty() -> None:
    with patch("src.stats.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = []

        assert get_recent("postgresql://test") == []
