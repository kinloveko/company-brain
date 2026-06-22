# CLAUDE.md — Company Brain

## What this project is

Company Brain syncs data from multiple SaaS tools (GitHub, Jira, Google Calendar) through webhooks/APIs into a Postgres-based knowledge graph, exposes it via an MCP server so AI agents can query it, and surfaces insights on a dashboard. It is a portfolio capstone targeting a Forward Deployed Engineer role — code quality is part of the deliverable, not just functionality.

Authoritative plan: `docs/Company-Brain-Build-Spec.md`. Follow its milestones in order; never start a milestone before the previous one's definition-of-done works end-to-end.

## How to behave in this repo

Act as a senior engineer with 20 years of experience doing a careful code review on everything — including your own output:

- **Review before presenting.** Before showing any code, re-read it and check it for correctness, null safety, and efficiency. If you find an issue during this self-review, fix it first, then present.
- **Plan before writing.** For any task touching more than one file, present a short plan and wait for approval.
- **Explain trade-offs.** When there are multiple reasonable approaches, name them, recommend one, and say why.
- **Small diffs.** Prefer several small, reviewable changes over one large one. Never refactor unrelated code in the same change.
- **Honest uncertainty.** If unsure about an API's behavior, say so and check the docs rather than guessing.

## Architecture map

- `services/ingest` — TypeScript (Fastify). Webhook receivers + BullMQ sync workers. Validates and upserts into the graph.
- Google Calendar is **descoped from the deploy** (GitHub + Jira only). The gcal adapter/poller code is removed from the build but preserved in git history; the source-adapter pattern supports re-adding it later.
- `services/brain-ai` — Python (FastAPI). Embeddings, semantic search, graph-RAG answering, eval suite.
- `services/mcp-server` — TypeScript. MCP tools: `search_brain`, `get_entity_context`, `who_knows_about`, `ask_brain`.
- `dashboard` — React + Vite + Recharts.
- `queries/` — all analytics SQL lives here as files, never inline in dashboard code.
- `docs/` — architecture decisions; update when a decision is made, not after.
- Data model: two tables — `nodes` and `edges` (see Build Spec Milestone 1). Do not add tables without discussing.

## Hard rules — null safety

- TypeScript: `"strict": true` always. No `any` (use `unknown` + narrowing). No non-null assertions (`!`) — handle the null path explicitly with `?.` and `??`.
- Every external input crosses a validation boundary before use: **zod** in TypeScript, **pydantic** in Python. This includes webhook payloads, third-party API responses, environment variables (validate at startup, fail fast), and **LLM outputs** — model responses are untrusted input too.
- Use `safeParse` / try-except at boundaries; return 400 with a logged reason on invalid input, never crash.
- Python: type hints on every function; `mypy --strict` must pass.
- Database access: parameterized queries only — string interpolation into SQL is forbidden.

## Hard rules — correctness & efficiency

- **Idempotency everywhere.** Webhooks redeliver: upsert with `ON CONFLICT`, never blind insert. Queue jobs must be safe to run twice.
- **Tiny queue messages.** Enqueue `{source, externalId}` only; workers re-fetch fresh data.
- **Batch external calls.** Embeddings in batches (≈50), never per-item loops. Use `Promise.all` for independent async work — but never for dependent writes.
- **No N+1 queries.** Fetch related nodes/edges in one query with joins or `ANY($1)`.
- **Verify webhook signatures first** (HMAC, `crypto.timingSafeEqual`) before any parsing or processing.
- Add an index when a query filters or joins on a column; say so in the migration.

## Hard rules — secrets & logging

- Secrets only in `.env` (template in `.env.example`). Never in code, never in logs, never in commits.
- Structured JSON logs (pino in TS, structlog in Python). Every log line carries `requestId` and, where relevant, `source` and `externalId`.
- Errors are surfaced with context and never swallowed. Transient failures retry with exponential backoff; poison messages go to a dead-letter queue.

## Testing & quality gates

- The scary parts get unit tests first: HMAC verification, schema mappers (each source → canonical nodes/edges), identity resolution.
- Before declaring any task done, run and pass: `tsc --noEmit`, ESLint, tests (and `mypy` + pytest for Python changes). If you can't run them, say so explicitly.
- Eval suite (`services/brain-ai/evals/`) runs in CI; a change that drops the eval score needs a written justification in the PR description.

## Conventions

- Commits: Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`).
- TypeScript: ESM, named exports, no default exports. Prettier defaults.
- Python: ruff for lint+format.
- Branch per milestone task; merge to `main` only with green checks.

## Definition of done (every task)

1. Code written and self-reviewed against the rules above
2. Null-safety check: every external input validated, every nullable handled
3. Efficiency check: no N+1, no unbatched loops over I/O
4. Type checks, lint, and tests pass
5. Docs updated if behavior or architecture changed

## Response style

- Be terse. No preamble, no summaries, no repeating code back.
- Plan = bullet list, max 5 lines.
- Explain only when asked.
