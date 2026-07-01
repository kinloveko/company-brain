# CLAUDE.md â€” Company Brain

## What this project is

Company Brain syncs data from GitHub, Jira, Google Calendar via webhooks/APIs into Postgres knowledge graph. Exposes via MCP server for AI agent queries. Surfaces insights on dashboard. Portfolio capstone for Forward Deployed Engineer role — code quality part of deliverable, not just functionality.

Authoritative plan: `docs/Company-Brain-Build-Spec.md`. Follow milestones in order. Never start milestone before previous one's definition-of-done works end-to-end.

## How to behave in this repo

Act as senior engineer, 20 years experience, careful code review on everything — including own output:

- **Review before presenting.** Before showing code, re-read, check correctness/null safety/efficiency. Issue found in self-review: fix first, then present.
- **Plan before writing.** Task touching 2+ files: present short plan, wait for approval.
- **Explain trade-offs.** Multiple reasonable approaches: name them, recommend one, say why.
- **Small diffs.** Prefer several small reviewable changes over one big one. Never refactor unrelated code in same change.
- **Honest uncertainty.** Unsure about API behavior: say so, check docs. Don't guess.

## Architecture map

- `services/ingest` — TypeScript (Fastify). Webhook receivers + BullMQ sync workers. Validates, upserts into graph.
- Google Calendar **descoped from deploy** (GitHub + Jira only). gcal adapter/poller code removed from build, preserved in git history. Source-adapter pattern supports re-adding later.
- `services/brain-ai` — Python (FastAPI). Embeddings, semantic search, graph-RAG answering, eval suite.
- `services/mcp-server` — TypeScript. MCP tools: `search_brain`, `get_entity_context`, `who_knows_about`, `ask_brain`.
- `dashboard` — React + Vite + Recharts.
- `queries/` — all analytics SQL lives here, never inline in dashboard code.
- `docs/` — architecture decisions; update when decision made, not after.
- Data model: two tables — `nodes` and `edges` (see Build Spec Milestone 1). Don't add tables without discussing.

## Hard rules â€” null safety

- TypeScript: `"strict": true` always. No `any` (use `unknown` + narrowing). No non-null assertions (`!`) — handle null path explicitly with `?.` and `??`.
- Every external input crosses validation boundary before use: **zod** in TypeScript, **pydantic** in Python. Includes webhook payloads, third-party API responses, env vars (validate at startup, fail fast), and **LLM outputs** — model responses untrusted input too.
- Use `safeParse` / try-except at boundaries. Return 400 with logged reason on invalid input, never crash.
- Python: type hints on every function; `mypy --strict` must pass.
- Database access: parameterized queries only — string interpolation into SQL forbidden.

## Hard rules â€” correctness & efficiency

- **Idempotency everywhere.** Webhooks redeliver: upsert with `ON CONFLICT`, never blind insert. Queue jobs safe to run twice.
- **Tiny queue messages.** Enqueue `{source, externalId}` only; workers re-fetch fresh data.
- **Batch external calls.** Embeddings in batches (â‰ˆ50), never per-item loops. Use `Promise.all` for independent async work — never for dependent writes.
- **No N+1 queries.** Fetch related nodes/edges in one query with joins or `ANY($1)`.
- **Verify webhook signatures first** (HMAC, `crypto.timingSafeEqual`) before any parsing or processing.
- Add index when query filters/joins on column; say so in migration.

## Hard rules â€” secrets & logging

- Secrets only in `.env` (template in `.env.example`). Never in code, logs, or commits.
- Structured JSON logs (pino in TS, structlog in Python). Every log line carries `requestId` and, where relevant, `source` and `externalId`.
- Errors surfaced with context, never swallowed. Transient failures retry with exponential backoff. Poison messages go to dead-letter queue.

## Testing & quality gates

- Scary parts get unit tests first: HMAC verification, schema mappers (each source â†’ canonical nodes/edges), identity resolution.
- Before declaring task done, run + pass: `tsc --noEmit`, ESLint, tests (and `mypy` + pytest for Python changes). Can't run them: say so explicitly.
- Eval suite (`services/brain-ai/evals/`) runs in CI. Change dropping eval score needs written justification in PR description.

## Conventions

- Commits: Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`).
- TypeScript: ESM, named exports, no default exports. Prettier defaults.
- Python: ruff for lint+format.
- Branch per milestone task. Merge to `main` only with green checks.

## Definition of done (every task)

1. Code written, self-reviewed against rules above
2. Null-safety check: every external input validated, every nullable handled
3. Efficiency check: no N+1, no unbatched loops over I/O
4. Type checks, lint, and tests pass
5. Docs updated if behavior or architecture changed

## Response style

- Be terse. No preamble, no summaries, no repeating code back.
- Plan = bullet list, max 5 lines.
- Explain only when asked.