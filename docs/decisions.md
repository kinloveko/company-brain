# Architecture Decisions

## ADR-001 — nodes schema: `label` + `properties jsonb` instead of source-specific columns

**Status:** Accepted

**Context:**
`nodes` table stores heterogeneous entities — GitHub issues, Jira tickets,
Google Calendar events, people. Types differ in source-specific
fields: issues have `body`, people have `avatar_url`, events have `start_time`.

Alternative: dedicated columns per field (e.g., `title`, `body`).

**Decision:**
Two generic columns:
- `label` — universal human-readable display name (maps to `title` for issues, `login` for people, `summary` for events)
- `properties jsonb` — source-specific fields, stored as bag

**Reasoning:**
- Dedicated columns (`title`, `body`) would be `NULL` for non-issue nodes — misleading schema
- Knowledge graph pattern treats all nodes uniformly; only `label` queried/displayed generically
- `properties` queryable via Postgres jsonb operators when source-specific fields needed
- Full-text search on `body`? Add `tsvector` generated column over `properties->>'body'`, no table-shape change

**Trade-off:**
Source-specific fields inside `properties` not type-enforced at DB level. Acceptable — all writes go through zod-validated mappers (`src/lib/github-mapper.ts`, future Jira/gcal equivalents) enforcing shape before insert.

---

## Backfill — GCal node type: `event` → `meeting`

GCal event nodes initially stored with `type = 'event'`. Canonical type per `docs/schema-mapping.md` is `'meeting'`. Any env where `npm run poll:gcal` ran before this fix needs one-off SQL:

```sql
UPDATE nodes
SET type = 'meeting', updated_at = now()
WHERE source = 'gcal' AND type = 'event';
```

No migration file — GCal poller not connected to live calendar in any known env at fix time.

---

## ADR-002 — embedding dimension: vector(1024) via voyage-3

**Status:** Accepted

**Context:**
`nodes.embedding` initially declared `vector(1536)`, matching OpenAI `text-embedding-ada-002` + legacy `voyage-large-2` model. Confirmed at integration time: `voyage-3` (current Voyage AI model) outputs 1024-dim vectors.

**Decision:**
Migration `003_embedding_dim.sql` alters column to `vector(1024)`. `VoyageEmbedder.MODEL = "voyage-3"` single place model name lives.

**Why safe:**
`embedding` column NULL on all rows — backfill hadn't run — no data lost.

**Trade-off:**
1024 dims vs 1536: less representational capacity, but voyage-3 newer model, better quality-per-dimension than voyage-large-2 (deprecated).

---

## ADR-003 — MCP server thin proxy over brain-ai (no direct DB access)

**Status:** Accepted

**Context:**
Milestone 4 adds `services/mcp-server` (TypeScript, stdio) exposing four tools to
AI agents: `search_brain`, `ask_brain`, `get_entity_context`, `who_knows_about`.
Graph + embeddings live behind `brain-ai` (Python). MCP server could
query Postgres directly or call brain-ai over HTTP.

**Decision:**
MCP server holds no DB connection. Every tool calls brain-ai endpoint,
zod-validates response. Two new brain-ai endpoints back tools 3 + 4:
- `POST /entity` — node lookup by label + 1-hop neighbors/edges (`get_entity_context`)
- `POST /who-knows` — embed topic, match nodes, rank connected `person` nodes (`who_knows_about`)

**Reasoning:**
- Single source of truth for graph access, embeddings, SQL safety lives in brain-ai
- No duplicated DB credentials, connection pooling, pgvector logic in second language
- Tool inputs + brain-ai responses both cross validation boundary (zod), per null-safety rules

**Trade-off:**
Extra network hop per tool call vs direct DB access. Acceptable: brain-ai
local, payloads small, isolation keeps MCP server stateless, trivially restartable. Tool failures (brain-ai down, bad shape) return structured
tool errors (`isError: true`) rather than crashing stdio session.

---

## ADR-004 — auto-triage defaults to suggest-only (`AUTO_ASSIGN=false`)

**Status:** Accepted

**Context:**
GitHub issue opened → worker runs observe→decide→act: ranks
proven resolvers via `who_knows_about(..., relation="resolved_by")`, applies
confidence gate (score ≥ 2, strictly beats #2), creates Jira ticket. Question:
should confident decision *auto-assign* ticket to winner, or only *suggest*
for human confirm?

**Decision:**
Assignment gated by env flag `AUTO_ASSIGN`, default `false`
(suggest-only). Off → every triaged ticket created **unassigned**, suggested
owner written into description + logged. Only `AUTO_ASSIGN=true` → confident,
Jira-identified winner gets assigned.

**Reasoning:**
- Automated assignment acts on *statistical* signal (semantic similarity +
  resolved-by history). Can be wrong — wrong assignment quietly puts work
  on wrong person, erodes trust in system.
- Suggest-only keeps human in loop for irreversible-feeling part
  (ownership) while still capturing value (ticket created, owner proposed,
  evidence linked).
- Safe default: fails least harmfully. Missing
  assignment trivially fixed; wrong one annoying, may go unnoticed.
- Capability fully built + tested — flipping `AUTO_ASSIGN=true` in
  env that trusts signal is one-line change — opt-in, not opt-out.

**Trade-off:**
Suggest-only means human still does final assignment click. Accepted: cost
one human action; alternative risks silent mis-assignment. Confidence
in ranking (see Rock 2 discrimination eval) can justify enabling
auto-assign later per-environment.

**Idempotency note:**
Before any Jira write, worker checks for existing
`github_issue --triggered--> jira_issue` edge, skips if present. Check
runs *before* `createJiraIssue` — redelivered webhook never creates second
ticket — dedup-before-act, not create-then-dedupe.

---

## ADR-005 — who_knows_about scoring: relevance-sum, not count

**Status:** Accepted

**Context:**
Original `who_knows_about` took top-K semantically-nearest nodes,
**counted** links to each person. Highest count won. Volume-dominated: person with 5 loosely-related resolved tickets outranks person
with 2 tightly-related ones, even when 2 squarely on query
topic. Auto-triage then routes to busiest resolver, not most relevant.

**Decision:**
Score by **content relevance**. For each person, sum cosine similarities
(to query) of connected tickets clearing relevance threshold;
irrelevant tickets contribute 0. Rank by that sum — closeness drives
ranking, count only tiebreaker (more *genuinely-relevant* tickets add
more). `PersonRank.score` now float.

Confidence gate (similarity terms): winner confident only if summed
relevance clears `MIN_CONFIDENT_SCORE` **and** beats #2 by `CONFIDENT_MARGIN`.
Below that → no confident owner → suggest-only (downstream behavior unchanged).

**Thresholds (tuned on real voyage-3 embeddings, not guessed):**
- `RELEVANCE_THRESHOLD = 0.40` — measured cosine sims put on-topic resolved
  tickets ≥0.43, off-topic ≤0.28; 0.40 sits in gap. 0.50
  rejected: discarded genuinely-relevant tickets, collapsed sum to
  single best match, defeating tiebreaker.
- `MIN_CONFIDENT_SCORE = 0.70` — one ticket grazing 0.40 bar (sum 0.40)
  must not auto-assign; 0.70 requires either one strong match (≥0.70, a
  near-duplicate already resolved) or several moderate ones. Real experts score
  1.2–1.5.
- `CONFIDENT_MARGIN = 0.15` — real winning margins 0.8+; 0.15 blocks
  near-ties so two comparable experts fall back to suggest-only.

All three env-configurable (`WHO_KNOWS_*`); defaults live in code.

**Verification (real data):**
- Discrimination eval (Billing vs Auth) still passes 8/8 under new scoring.
- New imbalanced-volume eval case locks fix: focused resolver with 2
  tightly-related tickets outranks high-volume resolver with 4 loose ones.
- Live: for "testing script" query, Gibsonder (2 testing tickets, sum 1.33)
  ranks above kin (5 login/dashboard/AI tickets, all below threshold → 0).

**Trade-off:**
Relevance query scans person's connected tickets rather than fixed
top-K — cost grows with graph size; acceptable at current scale, bounded
by relation filter (`resolved_by`). Thresholds embedding-model
specific — changing embedding model requires re-measuring, re-tuning.