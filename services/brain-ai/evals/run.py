from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

import voyageai.error
from pydantic import BaseModel

from src.embedder import Embedder, VoyageEmbedder
from src.env import settings
from src.rag import AnthropicLLM, AnswerResponse, LLMClient, answer

EVAL_DIR = Path(__file__).parent
DATASET = EVAL_DIR / "dataset.json"
RESULTS = EVAL_DIR / "results.md"

# Voyage free tier allows 3 requests/min; pace embed calls to stay under it.
_PACE_SECONDS = 21.0
_MAX_RETRIES = 4

ABSTENTION_PHRASES = (
    "don't know",
    "do not know",
    "don't have",
    "do not have",
    "no information",
    "not specified",
    "not mentioned",
    "not contain",
    "doesn't contain",
    "does not contain",
    "cannot find",
    "can't find",
    "unable to",
    "no record",
    "not available",
    "isn't available",
    "is not available",
    "no data",
    "not in the",
)


class EvalItem(BaseModel):
    id: str
    question: str
    type: Literal["factual", "abstention"]
    expected_any: list[str] = []


def score_factual(answer_text: str, expected_any: list[str]) -> bool:
    lowered = answer_text.lower()
    return any(exp.lower() in lowered for exp in expected_any)


def score_abstention(answer_text: str) -> bool:
    lowered = answer_text.lower()
    return any(phrase in lowered for phrase in ABSTENTION_PHRASES)


def load_dataset() -> list[EvalItem]:
    raw = json.loads(DATASET.read_text(encoding="utf-8"))
    return [EvalItem.model_validate(item) for item in raw]


def _answer_with_retry(
    question: str, embedder: Embedder, llm: LLMClient, db_url: str
) -> AnswerResponse:
    delay = 25.0
    for attempt in range(_MAX_RETRIES):
        try:
            return answer(question, embedder, llm, db_url)
        except voyageai.error.RateLimitError:
            if attempt == _MAX_RETRIES - 1:
                raise
            time.sleep(delay)
            delay *= 2
    raise RuntimeError("unreachable")


def _append_results(
    date: str, overall: tuple[int, int], factual: tuple[int, int], abst: tuple[int, int]
) -> None:
    op, on = overall
    pct = round(100 * op / on) if on else 0
    row = (
        f"| {date} | {op}/{on} ({pct}%) "
        f"| {factual[0]}/{factual[1]} | {abst[0]}/{abst[1]} |\n"
    )
    if RESULTS.exists():
        with RESULTS.open("a", encoding="utf-8") as fh:
            fh.write(row)
    else:
        header = (
            "# Eval Results\n\n"
            "| Date | Overall | Factual | Abstention |\n"
            "|---|---|---|---|\n"
        )
        RESULTS.write_text(header + row, encoding="utf-8")


def run() -> None:
    items = load_dataset()
    embedder = VoyageEmbedder(settings.VOYAGE_API_KEY)
    llm = AnthropicLLM(settings.ANTHROPIC_API_KEY)

    fact_pass = fact_total = abst_pass = abst_total = 0

    for idx, item in enumerate(items):
        if idx:
            time.sleep(_PACE_SECONDS)
        resp = _answer_with_retry(
            item.question, embedder, llm, settings.DATABASE_URL
        )
        if item.type == "factual":
            fact_total += 1
            ok = score_factual(resp.answer, item.expected_any)
            fact_pass += int(ok)
        else:
            abst_total += 1
            ok = score_abstention(resp.answer)
            abst_pass += int(ok)

        status = "PASS" if ok else "FAIL"
        snippet = resp.answer.replace("\n", " ")[:90]
        print(f"[{status}] {item.id} {item.question}")
        print(f"        -> {snippet}")

    overall_pass = fact_pass + abst_pass
    overall_total = fact_total + abst_total
    pct = round(100 * overall_pass / overall_total) if overall_total else 0

    print()
    print(f"Factual:    {fact_pass}/{fact_total}")
    print(f"Abstention: {abst_pass}/{abst_total}")
    print(f"Overall:    {overall_pass}/{overall_total} ({pct}%)")

    date = datetime.now(timezone.utc).date().isoformat()
    _append_results(
        date,
        (overall_pass, overall_total),
        (fact_pass, fact_total),
        (abst_pass, abst_total),
    )
    print(f"\nSaved to {RESULTS}")


if __name__ == "__main__":
    run()
