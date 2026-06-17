from __future__ import annotations

import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import anthropic
import httpx
import pytest

from src.rag import (
    SYSTEM_PROMPT,
    AnswerResponse,
    AnthropicLLM,
    ContextNode,
    LLMBusyError,
    RawAnswer,
    Relationship,
    SourceCitation,
    answer,
)
from src.search import SearchResult


def _make_overloaded() -> anthropic.OverloadedError:
    req = httpx.Request("POST", "https://api.anthropic.com/v1/messages")
    return anthropic.OverloadedError(
        "overloaded", response=httpx.Response(529, request=req), body=None
    )


def _seed(node_id: str) -> SearchResult:
    return SearchResult(
        id=node_id,
        source="github",
        type="pull_request",
        label="Fix login bug",
        score=0.9,
        properties={},
    )


def _ctx_node(
    node_id: str,
    label: str = "Fix login bug",
    properties: dict[str, object] | None = None,
    created_at: datetime | None = None,
) -> ContextNode:
    return ContextNode(
        id=node_id,
        source="github",
        type="pull_request",
        label=label,
        properties=properties or {},
        created_at=created_at,
    )


def test_no_seeds_returns_idk_without_calling_llm() -> None:
    llm = MagicMock()
    with patch("src.rag.search", return_value=[]):
        result = answer("anything", MagicMock(), llm, "postgresql://test")

    assert result.sources == []
    assert "don't have enough information" in result.answer
    llm.answer.assert_not_called()


def test_empty_subgraph_returns_idk_without_calling_llm() -> None:
    llm = MagicMock()
    seed_id = str(uuid.uuid4())
    with (
        patch("src.rag.search", return_value=[_seed(seed_id)]),
        patch("src.rag.psycopg.connect"),
        patch("src.rag._fetch_subgraph", return_value=([], [])),
    ):
        result = answer("q", MagicMock(), llm, "postgresql://test")

    assert result.answer.startswith("I don't")
    assert result.sources == []
    llm.answer.assert_not_called()


def test_valid_citation_is_returned() -> None:
    node_id = str(uuid.uuid4())
    llm = MagicMock()
    llm.answer.return_value = RawAnswer(
        answer="It fixes login.", cited_node_ids=[node_id]
    )

    with (
        patch("src.rag.search", return_value=[_seed(node_id)]),
        patch("src.rag.psycopg.connect"),
        patch("src.rag._fetch_subgraph", return_value=([_ctx_node(node_id)], [])),
    ):
        result = answer("q", MagicMock(), llm, "postgresql://test")

    assert result.answer == "It fixes login."
    assert len(result.sources) == 1
    assert result.sources[0].id == node_id
    assert result.sources[0].label == "Fix login bug"
    assert result.sources[0].source == "github"
    assert result.sources[0].type == "pull_request"
    assert result.sources[0].key_properties.status is None


def test_hallucinated_citation_is_filtered_out() -> None:
    real_id = str(uuid.uuid4())
    fake_id = str(uuid.uuid4())
    llm = MagicMock()
    llm.answer.return_value = RawAnswer(
        answer="Answer", cited_node_ids=[fake_id, real_id, real_id]
    )

    with (
        patch("src.rag.search", return_value=[_seed(real_id)]),
        patch("src.rag.psycopg.connect"),
        patch("src.rag._fetch_subgraph", return_value=([_ctx_node(real_id)], [])),
    ):
        result = answer("q", MagicMock(), llm, "postgresql://test")

    assert [s.id for s in result.sources] == [real_id]
    assert isinstance(result.sources[0], SourceCitation)


def test_key_properties_extracted_from_node_properties() -> None:
    node_id = str(uuid.uuid4())
    llm = MagicMock()
    llm.answer.return_value = RawAnswer(answer="ok", cited_node_ids=[node_id])
    node = _ctx_node(
        node_id,
        "Brain:Ticket for queue",
        {"key": "KAN-7", "status": "Done", "priority": "Medium"},
    )

    with (
        patch("src.rag.search", return_value=[_seed(node_id)]),
        patch("src.rag.psycopg.connect"),
        patch("src.rag._fetch_subgraph", return_value=([node], [])),
    ):
        result = answer("q", MagicMock(), llm, "postgresql://test")

    kp = result.sources[0].key_properties
    assert kp.key == "KAN-7"
    assert kp.status == "Done"
    assert kp.priority == "Medium"
    assert kp.number is None


def test_refusal_returns_idk() -> None:
    node_id = str(uuid.uuid4())
    llm = MagicMock()
    llm.answer.return_value = None

    with (
        patch("src.rag.search", return_value=[_seed(node_id)]),
        patch("src.rag.psycopg.connect"),
        patch("src.rag._fetch_subgraph", return_value=([_ctx_node(node_id)], [])),
    ):
        result = answer("q", MagicMock(), llm, "postgresql://test")

    assert isinstance(result, AnswerResponse)
    assert result.sources == []
    assert result.answer.startswith("I don't")


def test_relationships_appear_in_prompt() -> None:
    node_id = str(uuid.uuid4())
    other_id = str(uuid.uuid4())
    llm = MagicMock()
    llm.answer.return_value = RawAnswer(answer="ok", cited_node_ids=[])
    rel = Relationship(
        from_label="Alice", relation="authored", to_label="Fix login bug"
    )

    with (
        patch("src.rag.search", return_value=[_seed(node_id)]),
        patch("src.rag.psycopg.connect"),
        patch(
            "src.rag._fetch_subgraph",
            return_value=([_ctx_node(node_id), _ctx_node(other_id, "Alice")], [rel]),
        ),
    ):
        answer("Who fixed login?", MagicMock(), llm, "postgresql://test")

    _system, prompt = llm.answer.call_args.args
    assert "Alice --authored--> Fix login bug" in prompt
    assert f"[{node_id}]" in prompt


def test_whitelisted_properties_appear_in_prompt() -> None:
    node_id = str(uuid.uuid4())
    llm = MagicMock()
    llm.answer.return_value = RawAnswer(answer="ok", cited_node_ids=[])
    node = _ctx_node(
        node_id,
        "Brain:Ticket for queue",
        {"key": "KAN-7", "status": "To Do", "avatarUrls": {"16x16": "x"}},
    )

    with (
        patch("src.rag.search", return_value=[_seed(node_id)]),
        patch("src.rag.psycopg.connect"),
        patch("src.rag._fetch_subgraph", return_value=([node], [])),
    ):
        answer("status of KAN-7?", MagicMock(), llm, "postgresql://test")

    _system, prompt = llm.answer.call_args.args
    assert "key=KAN-7" in prompt
    assert "status=To Do" in prompt
    assert "avatarUrls" not in prompt


def test_created_at_appears_in_prompt() -> None:
    node_id = str(uuid.uuid4())
    llm = MagicMock()
    llm.answer.return_value = RawAnswer(answer="ok", cited_node_ids=[])
    node = _ctx_node(
        node_id,
        "Brain with queue",
        created_at=datetime(2026, 6, 15, 8, 40, 20, tzinfo=timezone.utc),
    )

    with (
        patch("src.rag.search", return_value=[_seed(node_id)]),
        patch("src.rag.psycopg.connect"),
        patch("src.rag._fetch_subgraph", return_value=([node], [])),
    ):
        answer("which came first?", MagicMock(), llm, "postgresql://test")

    _system, prompt = llm.answer.call_args.args
    assert "created 2026-06-15 08:40 UTC" in prompt


def test_missing_created_at_is_omitted() -> None:
    node_id = str(uuid.uuid4())
    llm = MagicMock()
    llm.answer.return_value = RawAnswer(answer="ok", cited_node_ids=[])
    node = _ctx_node(node_id, "No timestamp", created_at=None)

    with (
        patch("src.rag.search", return_value=[_seed(node_id)]),
        patch("src.rag.psycopg.connect"),
        patch("src.rag._fetch_subgraph", return_value=([node], [])),
    ):
        answer("anything", MagicMock(), llm, "postgresql://test")

    _system, prompt = llm.answer.call_args.args
    assert "created " not in prompt


def test_llm_retries_on_529_then_succeeds() -> None:
    raw_resp = MagicMock()
    raw_resp.stop_reason = "end_turn"
    raw_resp.parsed_output = RawAnswer(answer="recovered", cited_node_ids=[])

    with patch("src.rag.anthropic.Anthropic") as mock_cls:
        mock_client = mock_cls.return_value
        mock_client.messages.parse.side_effect = [_make_overloaded(), raw_resp]
        llm = AnthropicLLM(api_key="test-key")
        with patch("time.sleep") as mock_sleep:
            result = llm.answer(SYSTEM_PROMPT, "q")

    assert result is not None
    assert result.answer == "recovered"
    mock_sleep.assert_called_once()
    assert mock_client.messages.parse.call_count == 2


def test_llm_raises_llm_busy_after_all_529() -> None:
    with patch("src.rag.anthropic.Anthropic") as mock_cls:
        mock_client = mock_cls.return_value
        mock_client.messages.parse.side_effect = [_make_overloaded()] * 3
        llm = AnthropicLLM(api_key="test-key")
        with patch("time.sleep"):
            with pytest.raises(LLMBusyError):
                llm.answer(SYSTEM_PROMPT, "q")

    assert mock_client.messages.parse.call_count == 3
