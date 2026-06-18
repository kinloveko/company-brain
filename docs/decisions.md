# Architecture Decisions

## ADR-001 — nodes schema: `label` + `properties jsonb` instead of source-specific columns

**Status:** Accepted

**Context:**
The `nodes` table stores heterogeneous entities — GitHub issues, Jira tickets,
Google Calendar events, and people. These types have different source-specific
fields: issues have `body`, people have `avatar_url`, events have `start_time`.

An alternative would be dedicated columns per field (e.g., `title`, `body`).

**Decision:**
Use two generic columns:
- `label` — universal human-readable display name (maps to `title` for issues, `login` for people, `summary` for events)
- `properties jsonb` — source-specific fields stored as a bag

**Reasoning:**
- Dedicated columns (e.g., `title`, `body`) would be `NULL` for all non-issue nodes, making the schema misleading
- The knowledge graph pattern treats all nodes uniformly; only `label` needs to be queried/displayed generically
- `properties` is queryable via Postgres jsonb operators when source-specific fields are needed
- If full-text search on `body` is required, a `tsvector` generated column can be added over `properties->>'body'` without changing the table shape

**Trade-off:**
Source-specific fields inside `properties` are not type-enforced at the DB level. This is acceptable because all writes go through zod-validated mappers (`src/lib/github-mapper.ts`, future Jira/gcal equivalents) which enforce shape before insert.

---

## Backfill — GCal node type: `event` → `meeting`

GCal event nodes were initially stored with `type = 'event'`. The canonical type per `docs/schema-mapping.md` is `'meeting'`. Any environment where `npm run poll:gcal` was run before this fix was applied needs the following one-off SQL:

```sql
UPDATE nodes
SET type = 'meeting', updated_at = now()
WHERE source = 'gcal' AND type = 'event';
```

No migration file — the GCal poller had not been connected to a live calendar in any known environment at the time of the fix.

---

## ADR-002 — embedding dimension: vector(1024) via voyage-3

**Status:** Accepted

**Context:**
`nodes.embedding` was initially declared as `vector(1536)`, matching OpenAI `text-embedding-ada-002` and the legacy `voyage-large-2` model. Confirmed at integration time that `voyage-3` (the current Voyage AI model) outputs 1024-dim vectors.

**Decision:**
Migration `003_embedding_dim.sql` alters the column to `vector(1024)`. `VoyageEmbedder.MODEL = "voyage-3"` is the single place the model name lives.

**Why safe:**
The `embedding` column was NULL on all rows — backfill had not run — so no data was lost.

**Trade-off:**
1024 dims vs 1536: slightly less representational capacity, but voyage-3 is a newer model with better quality-per-dimension than voyage-large-2 (deprecated).

---

## ADR-003 — MCP server is a thin proxy over brain-ai (no direct DB access)

**Status:** Accepted

**Context:**
Milestone 4 adds `services/mcp-server` (TypeScript, stdio) exposing four tools to
AI agents: `search_brain`, `ask_brain`, `get_entity_context`, `who_knows_about`.
The graph and embeddings live behind `brain-ai` (Python). The MCP server could
either query Postgres directly or call brain-ai over HTTP.

**Decision:**
The MCP server holds no DB connection. Every tool calls a brain-ai endpoint and
zod-validates the response. Two new brain-ai endpoints back tools 3 and 4:
- `POST /entity` — node lookup by label + 1-hop neighbors/edges (`get_entity_context`)
- `POST /who-knows` — embed topic, match nodes, rank connected `person` nodes (`who_knows_about`)

**Reasoning:**
- Single source of truth for graph access, embeddings, and SQL safety lives in brain-ai
- No duplicated DB credentials, connection pooling, or pgvector logic in a second language
- Tool inputs and brain-ai responses both cross a validation boundary (zod), per the null-safety rules

**Trade-off:**
An extra network hop per tool call vs. direct DB access. Acceptable: brain-ai is
local, the payloads are small, and the isolation keeps the MCP server stateless and
trivially restartable. Tool failures (brain-ai down, bad shape) return structured
tool errors (`isError: true`) rather than crashing the stdio session.

---

## ADR-004 — auto-triage defaults to suggest-only (`AUTO_ASSIGN=false`)

**Status:** Accepted

**Context:**
When a GitHub issue is opened, the worker runs observe→decide→act: it ranks
proven resolvers via `who_knows_about(..., relation="resolved_by")`, applies a
confidence gate (score ≥ 2 and strictly beats #2), and creates a Jira ticket. The
question is whether a confident decision should *automatically assign* the ticket
to the winner, or only *suggest* them for a human to confirm.

**Decision:**
Assignment is gated by an env flag `AUTO_ASSIGN`, defaulting to `false`
(suggest-only). With it off, every triaged ticket is created **unassigned**, with
the suggested owner written into the description and logged. Only with
`AUTO_ASSIGN=true` does a confident, Jira-identified winner get assigned.

**Reasoning:**
- An automated assignment acts on a *statistical* signal (semantic similarity +
  resolved-by history). It can be wrong, and a wrong assignment quietly puts work
  on the wrong person — eroding trust in the whole system.
- Suggest-only keeps a human in the loop for the irreversible-feeling part
  (ownership) while still capturing the value (ticket created, owner proposed,
  evidence linked).
- The safe default must be the one that fails least harmfully. A missing
  assignment is trivially fixed; a wrong one is annoying and may go unnoticed.
- The capability is fully built and tested, so flipping `AUTO_ASSIGN=true` in an
  environment that trusts the signal is a one-line change — opt-in, not opt-out.

**Trade-off:**
Suggest-only means a human still does the final assignment click. Accepted: the
cost is one human action; the alternative risks silent mis-assignment. Confidence
in the ranking (see the Rock 2 discrimination eval) can justify enabling
auto-assign later per-environment.

**Idempotency note:**
Before any Jira write, the worker checks for an existing
`github_issue --triggered--> jira_issue` edge and skips if present. The check
runs *before* `createJiraIssue`, so a redelivered webhook never creates a second
ticket — dedup-before-act, not create-then-dedupe.

---

## ADR-005 — who_knows_about scoring: relevance-sum, not count

**Status:** Accepted

**Context:**
The original `who_knows_about` took the top-K semantically-nearest nodes and
**counted** how many linked to each person. Highest count won. This is
volume-dominated: a person with 5 loosely-related resolved tickets outranks a
person with 2 tightly-related ones, even when the 2 are squarely on the query
topic. Auto-triage then routes to the busiest resolver, not the most relevant.

**Decision:**
Score by **content relevance**. For each person, sum the cosine similarities
(to the query) of their connected tickets that clear a relevance threshold;
irrelevant tickets contribute 0. Rank by that sum — closeness drives the
ranking and count is only a tiebreaker (more *genuinely-relevant* tickets add
more). `PersonRank.score` is now a float.

Confidence gate (similarity terms): a winner is confident only if its summed
relevance clears `MIN_CONFIDENT_SCORE` **and** beats #2 by `CONFIDENT_MARGIN`.
Below that → no confident owner → suggest-only (downstream behavior unchanged).

**Thresholds (tuned on real voyage-3 embeddings, not guessed):**
- `RELEVANCE_THRESHOLD = 0.40` — measured cosine sims put on-topic resolved
  tickets at ≥0.43 and off-topic at ≤0.28; 0.40 sits in that gap. 0.50 was
  rejected: it discarded genuinely-relevant tickets and collapsed the sum to a
  single best match, defeating the tiebreaker.
- `MIN_CONFIDENT_SCORE = 0.70` — one ticket grazing the 0.40 bar (sum 0.40)
  must not auto-assign; 0.70 requires either one strong match (≥0.70, a
  near-duplicate already resolved) or several moderate ones. Real experts score
  1.2–1.5.
- `CONFIDENT_MARGIN = 0.15` — real winning margins are 0.8+; 0.15 blocks
  near-ties so two comparable experts fall back to suggest-only.

All three are env-configurable (`WHO_KNOWS_*`); defaults live in code.

**Verification (real data):**
- Discrimination eval (Billing vs Auth) still passes 8/8 under the new scoring.
- New imbalanced-volume eval case locks the fix: a focused resolver with 2
  tightly-related tickets outranks a high-volume resolver with 4 loose ones.
- Live: for a "testing script" query, Gibsonder (2 testing tickets, sum 1.33)
  ranks above kin (5 login/dashboard/AI tickets, all below threshold → 0).

**Trade-off:**
The relevance query scans a person's connected tickets rather than a fixed
top-K, so cost grows with graph size; acceptable at current scale and bounded
by the relation filter (`resolved_by`). The thresholds are embedding-model
specific — changing the embedding model requires re-measuring and re-tuning.
