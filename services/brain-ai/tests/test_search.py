from __future__ import annotations

import uuid
from unittest.mock import MagicMock, patch

from src.search import search


def _make_row(
    node_id: str,
    source: str = "github",
    node_type: str = "pull_request",
    label: str = "Fix bug",
    properties: dict[str, object] | None = None,
    score: float = 0.9,
) -> tuple[str, str, str, str, dict[str, object] | None, float]:
    return (node_id, source, node_type, label, properties, score)


def test_search_returns_ranked_results() -> None:
    mock_embedder = MagicMock()
    mock_embedder.embed.return_value = [[0.1] * 1024]

    fake_id = str(uuid.uuid4())

    with patch("src.search.psycopg.connect") as mock_connect:
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn
        mock_conn.execute.return_value.fetchall.return_value = [
            _make_row(fake_id, score=0.95)
        ]

        results = search("login bug fix", 5, mock_embedder, "postgresql://test")

    assert len(results) == 1
    assert results[0].id == fake_id
    assert results[0].score == 0.95
    assert results[0].source == "github"
    mock_embedder.embed.assert_called_once_with(["login bug fix"])


def test_search_empty_results() -> None:
    mock_embedder = MagicMock()
    mock_embedder.embed.return_value = [[0.1] * 1024]

    with patch("src.search.psycopg.connect") as mock_connect:
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn
        mock_conn.execute.return_value.fetchall.return_value = []

        results = search("nothing matches", 5, mock_embedder, "postgresql://test")

    assert results == []


def test_search_respects_top_k() -> None:
    mock_embedder = MagicMock()
    mock_embedder.embed.return_value = [[0.1] * 1024]

    fake_rows = [
        _make_row(str(uuid.uuid4()), score=round(0.9 - i * 0.1, 1)) for i in range(3)
    ]

    with patch("src.search.psycopg.connect") as mock_connect:
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn
        mock_conn.execute.return_value.fetchall.return_value = fake_rows

        results = search("some query", 3, mock_embedder, "postgresql://test")

    assert len(results) == 3
    assert results[0].score >= results[1].score >= results[2].score


def test_search_non_dict_properties_defaults_to_empty() -> None:
    mock_embedder = MagicMock()
    mock_embedder.embed.return_value = [[0.1] * 1024]

    fake_id = str(uuid.uuid4())
    row = (fake_id, "jira", "issue", "Bug report", None, 0.8)

    with patch("src.search.psycopg.connect") as mock_connect:
        mock_conn = MagicMock()
        mock_connect.return_value.__enter__.return_value = mock_conn
        mock_conn.execute.return_value.fetchall.return_value = [row]

        results = search("bug", 5, mock_embedder, "postgresql://test")

    assert results[0].properties == {}
