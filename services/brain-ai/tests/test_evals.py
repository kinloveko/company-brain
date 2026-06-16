from __future__ import annotations

from evals.run import (
    EvalItem,
    load_dataset,
    score_abstention,
    score_factual,
)


def test_factual_matches_case_insensitive_substring() -> None:
    assert score_factual("The status of KAN-7 is To Do.", ["to do"])
    assert score_factual("Reported by Kenneth Dela Cruz.", ["Kenneth", "Alice"])


def test_factual_fails_when_no_expected_present() -> None:
    assert not score_factual("It is In Progress.", ["To Do"])
    assert not score_factual("anything", [])


def test_abstention_detects_negative_knowledge() -> None:
    assert score_abstention("I don't have enough information to answer that.")
    assert score_abstention("The assignee is not specified in the graph.")
    assert score_abstention("There is no record of that meeting.")


def test_abstention_false_on_confident_answer() -> None:
    assert not score_abstention("KAN-7 was reported by Kenneth Dela Cruz.")


def test_dataset_loads_and_validates() -> None:
    items = load_dataset()
    assert 15 <= len(items) <= 20
    assert all(isinstance(i, EvalItem) for i in items)
    assert all(i.expected_any for i in items if i.type == "factual")
    assert any(i.type == "abstention" for i in items)
    ids = [i.id for i in items]
    assert len(ids) == len(set(ids))
