from __future__ import annotations

import uuid
from unittest.mock import MagicMock, patch

from src.node_embed import embed_nodes, node_text


def test_node_text_appends_body_when_present() -> None:
    assert (
        node_text("Login bug", {"body": "cannot sign in"}) == "Login bug cannot sign in"
    )


def test_node_text_label_only_when_body_blank_or_missing() -> None:
    assert node_text("Login bug", {}) == "Login bug"
    assert node_text("Login bug", {"body": "   "}) == "Login bug"
    assert node_text("Login bug", {"body": 123}) == "Login bug"


def test_embed_nodes_embeds_given_ids_and_updates() -> None:
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024, [0.2] * 1024]
    id1, id2 = str(uuid.uuid4()), str(uuid.uuid4())

    with patch("src.node_embed.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = [
            (id1, "Issue one", {"body": "details"}),
            (id2, "Issue two", {}),
        ]

        count = embed_nodes([id1, id2], embedder, "postgresql://test")

    assert count == 2
    embedder.embed.assert_called_once_with(["Issue one details", "Issue two"])
    # 1 SELECT + 2 UPDATEs
    assert conn.execute.call_count == 3
    conn.commit.assert_called_once()


def test_embed_nodes_empty_list_is_noop() -> None:
    embedder = MagicMock()

    with patch("src.node_embed.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn

        count = embed_nodes([], embedder, "postgresql://test")

    assert count == 0
    embedder.embed.assert_not_called()
    conn.execute.assert_not_called()


def test_embed_nodes_none_selects_null_embeddings() -> None:
    embedder = MagicMock()
    embedder.embed.return_value = [[0.1] * 1024]
    nid = str(uuid.uuid4())

    with patch("src.node_embed.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = [(nid, "Solo", {})]

        count = embed_nodes(None, embedder, "postgresql://test")

    assert count == 1
    sql = conn.execute.call_args_list[0].args[0]
    assert "embedding IS NULL" in sql


def test_embed_nodes_no_rows_returns_zero() -> None:
    embedder = MagicMock()

    with patch("src.node_embed.psycopg.connect") as connect:
        conn = MagicMock()
        connect.return_value.__enter__.return_value = conn
        conn.execute.return_value.fetchall.return_value = []

        count = embed_nodes([str(uuid.uuid4())], embedder, "postgresql://test")

    assert count == 0
    embedder.embed.assert_not_called()
