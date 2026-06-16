from __future__ import annotations

from unittest.mock import MagicMock, patch

from src.embed import BATCH_SIZE, embed_texts


def _fake_embed_result(n: int) -> MagicMock:
    result = MagicMock()
    result.embeddings = [[float(i)] * 4 for i in range(n)]
    return result


@patch("voyageai.Client")
def test_empty_input_makes_no_api_call(mock_client_class: MagicMock) -> None:
    result = embed_texts([])
    mock_client_class.assert_not_called()
    assert result == []


@patch("voyageai.Client")
def test_single_batch(mock_client_class: MagicMock) -> None:
    mock_client = mock_client_class.return_value
    mock_client.embed.return_value = _fake_embed_result(3)

    result = embed_texts(["a", "b", "c"])

    assert mock_client.embed.call_count == 1
    assert len(result) == 3


@patch("voyageai.Client")
def test_batching_splits_at_batch_size(mock_client_class: MagicMock) -> None:
    mock_client = mock_client_class.return_value
    mock_client.embed.side_effect = [
        _fake_embed_result(BATCH_SIZE),
        _fake_embed_result(BATCH_SIZE),
        _fake_embed_result(1),
    ]

    texts = ["text"] * (BATCH_SIZE * 2 + 1)
    result = embed_texts(texts)

    assert mock_client.embed.call_count == 3
    assert len(result) == len(texts)
    for call in mock_client.embed.call_args_list:
        batch_arg: list[str] = call.args[0]
        assert len(batch_arg) <= BATCH_SIZE


@patch("voyageai.Client")
def test_exact_batch_boundary(mock_client_class: MagicMock) -> None:
    mock_client = mock_client_class.return_value
    mock_client.embed.return_value = _fake_embed_result(BATCH_SIZE)

    result = embed_texts(["x"] * BATCH_SIZE)

    assert mock_client.embed.call_count == 1
    assert len(result) == BATCH_SIZE


@patch("voyageai.Client")
def test_result_order_preserved(mock_client_class: MagicMock) -> None:
    mock_client = mock_client_class.return_value
    first_batch = [[1.0, 2.0]] * BATCH_SIZE
    second_batch = [[3.0, 4.0]] * 5
    first_result = MagicMock()
    first_result.embeddings = first_batch
    second_result = MagicMock()
    second_result.embeddings = second_batch
    mock_client.embed.side_effect = [first_result, second_result]

    result = embed_texts(["x"] * (BATCH_SIZE + 5))

    assert result[:BATCH_SIZE] == first_batch
    assert result[BATCH_SIZE:] == second_batch
