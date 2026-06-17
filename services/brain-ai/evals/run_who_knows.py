"""Run who_knows_about discrimination evals.

Each case is a topic with an expected #1 person (or null for ambiguous topics
that should produce no confident winner). Proves the ranking discriminates
semantically — paraphrased topics, not the exact ticket wording.

Prereq: python evals/seed_people.py  (seeds the synthetic experts + tickets).

Run from services/brain-ai/:
    python -m evals.run_who_knows
"""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path

import voyageai.error
from pydantic import BaseModel

from src.embedder import EmbedBusyError, Embedder, VoyageEmbedder
from src.env import settings
from src.graph import PersonRank, who_knows_about

EVAL_DIR = Path(__file__).parent
DATASET = EVAL_DIR / "who_knows_dataset.json"
RESULTS = EVAL_DIR / "results.md"
SECTION_HEADER = "## Who-Knows Discrimination"

# Voyage free tier allows 3 requests/min; pace embed calls to stay under it.
_PACE_SECONDS = 22.0
_MAX_RETRIES = 4
# On a rate-limit, wait a full window so the rolling 3-RPM quota clears. The
# embedder retries fast internally then raises EmbedBusyError; a short backoff
# would just re-hit the same saturated minute.
_RATELIMIT_BACKOFF = 60.0
# who_knows_about wraps a Voyage rate-limit as EmbedBusyError; the raw error
# can also surface. Retry on either.
_RETRYABLE = (EmbedBusyError, voyageai.error.RateLimitError)

# Tight top_k so only topically-near tickets count toward a person's score.
# With 3 tickets per theme, a themed query scores its expert ~3 and the other
# expert ~1 — crisp discrimination. A loose top_k would match every ticket
# regardless of topic and tie the experts.
_TOP_K = 4

# Confidence bar. A winner is trustworthy if it either matched a clear majority
# of a theme (all 3 of its tickets) or out-scored a real competitor. A lone,
# weak match (e.g. score 2 with no rival) is ambiguous noise, not a winner.
_CLEAR_MAJORITY_SCORE = 3  # = tickets per theme; a full sweep of one theme
_BEAT_RIVAL_SCORE = 2


class EvalCase(BaseModel):
    id: str
    topic: str
    expect_top: str | None = None


def load_dataset() -> list[EvalCase]:
    raw = json.loads(DATASET.read_text(encoding="utf-8"))
    return [EvalCase.model_validate(item) for item in raw]


def confident_winner(ranked: list[PersonRank]) -> str | None:
    """Return the #1 label if it clears the confidence bar, else None."""
    if not ranked:
        return None
    top = ranked[0]
    beats_rival = len(ranked) > 1 and ranked[1].score < top.score
    no_rival = len(ranked) == 1
    # Clear majority of a theme — trustworthy even with no rival in the list.
    if top.score >= _CLEAR_MAJORITY_SCORE and (no_rival or beats_rival):
        return top.person.label
    # Weaker score is only trustworthy if it out-scored a real competitor.
    if top.score >= _BEAT_RIVAL_SCORE and beats_rival:
        return top.person.label
    return None


def _rank_with_retry(topic: str, embedder: Embedder, db_url: str) -> list[PersonRank]:
    delay = _RATELIMIT_BACKOFF
    for attempt in range(_MAX_RETRIES):
        try:
            return who_knows_about(topic, embedder, db_url, top_k=_TOP_K)
        except _RETRYABLE:
            if attempt == _MAX_RETRIES - 1:
                raise
            print(f"        rate-limited, backing off {delay:.0f}s…")
            time.sleep(delay)
            delay *= 1.5
    raise RuntimeError("unreachable")


def _append_results(date: str, passed: int, total: int) -> None:
    pct = round(100 * passed / total) if total else 0
    row = f"| {date} | {passed}/{total} ({pct}%) | top_k={_TOP_K} |\n"
    existing = RESULTS.read_text(encoding="utf-8") if RESULTS.exists() else ""
    if SECTION_HEADER in existing:
        with RESULTS.open("a", encoding="utf-8") as fh:
            fh.write(row)
    else:
        block = (
            f"\n{SECTION_HEADER}\n\n| Date | Accuracy | Config |\n|---|---|---|\n{row}"
        )
        with RESULTS.open("a", encoding="utf-8") as fh:
            fh.write(block)


def run() -> None:
    cases = load_dataset()
    embedder = VoyageEmbedder(settings.VOYAGE_API_KEY)

    passed = 0
    for idx, case in enumerate(cases):
        if idx:
            time.sleep(_PACE_SECONDS)
        ranked = _rank_with_retry(case.topic, embedder, settings.DATABASE_URL)
        winner = confident_winner(ranked)

        if case.expect_top is None:
            ok = winner is None
        else:
            ok = winner == case.expect_top
        passed += int(ok)

        status = "PASS" if ok else "FAIL"
        board = ", ".join(f"{r.person.label}={r.score}" for r in ranked) or "(none)"
        expected = (
            case.expect_top if case.expect_top is not None else "no confident winner"
        )
        print(f'[{status}] {case.id} "{case.topic}"')
        print(f"        expected: {expected}")
        print(f"        ranked:   {board}")
        print(f"        winner:   {winner if winner is not None else '(none)'}")

    total = len(cases)
    pct = round(100 * passed / total) if total else 0
    print()
    print(f"Accuracy: {passed}/{total} ({pct}%)")

    date = datetime.now(timezone.utc).date().isoformat()
    _append_results(date, passed, total)
    print(f"Saved to {RESULTS}")


if __name__ == "__main__":
    run()
