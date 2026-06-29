# Company Brain

[![CI](https://github.com/kinloveko/company-brain/actions/workflows/ci.yml/badge.svg)](https://github.com/kinloveko/company-brain/actions/workflows/ci.yml)


## Demo
<video src="https://github.com/user-attachments/assets/9f8c3956-e290-439c-bf0c-6b0b96b076fd" controls></video>

<img width="665" height="252" alt="Screenshot 2026-06-29 105734" src="https://github.com/user-attachments/assets/e5661716-85e7-474f-af72-7a911d8b342f" />


When a GitHub issue arrives, who should own it? Not the person with the most
open tickets — the person whose resolved history is most semantically similar
to the new problem. Company Brain syncs GitHub and Jira through webhooks into
a Postgres knowledge graph, embeds every node with Voyage AI, and uses cosine
similarity over resolved-ticket history to route new issues to the right
engineer. A confidence gate defers to manual triage when no clear owner
emerges. The same graph backs an MCP server for AI agent queries and a React
dashboard for humans.

---

## Architecture

```
GitHub/Jira webhooks
        │
        ▼
  API Gateway (HTTP API)
        │
        ▼
  ingest Lambda (Fastify)         ← HMAC verification, zod validation, upsert
        │
        ├── writes node/edge ──→ Neon Postgres (pgvector)
        │
        └── enqueues {source, externalId} ──→ SQS
                                                    │
                                                    ▼
                                             worker Lambda
                                                    │
                                                    └── calls ──→ brain-ai Lambda (Function URL)
                                                                        │
                                                                        ├── POST /embed-node
                                                                        ├── POST /who-knows
                                                                        └── POST /ask

Neon Postgres ◄─────────────────────────────────────────────────────────┘
        │
        ├── brain-ai Lambda (FastAPI, container image)
        │     ├── /search, /who-knows, /ask, /entity, /stats, /recent
        │     └── reads/writes embeddings via pgvector
        │
        ├── MCP server (TypeScript, stdio)
        │     └── tools: search_brain  ask_brain  get_entity_context  who_knows_about
        │
        └── Dashboard (React/Vite → S3 + CloudFront)
              └── calls brain-ai Function URL directly from the browser
```

**AWS services:** API Gateway (HTTP API), Lambda (zip for ingest + worker,
container image for brain-ai), SQS, S3, CloudFront (OAC), SSM Parameter Store,
IAM (OIDC role for CI/CD), CloudWatch Logs. Infrastructure defined in AWS SAM
(`template.yaml`) and CloudFormation (`infra/template-dashboard.yaml`).
Database: Neon Postgres (serverless) with the pgvector extension.

---

## Key Technical Decisions

### Generic nodes/edges schema (`properties jsonb`)

All entities — GitHub issues, Jira tickets, people — live in two tables:
`nodes` and `edges`. Source-specific fields go into a `jsonb` `properties`
column; only `label` (the human-readable name) is a top-level column. The
alternative — dedicated columns per field — would leave most columns NULL for
most node types, making the schema lie about its shape. Writes go through
zod-validated mappers before touching the DB, so the lack of column-level
enforcement is acceptable. `properties` is still queryable via Postgres jsonb
operators when needed. ([ADR-001](docs/decisions.md))

### Triage scoring: relevance sum, not count

The naive approach counts how many of a person's resolved tickets land in the
top-K nearest neighbors to a new issue. That is volume-dominated: five loosely
related resolutions beats two tightly related ones. Company Brain scores by
summing cosine similarities (above a 0.40 threshold) across all a person's
resolved tickets — closeness drives the rank, and count is only a tiebreaker
for genuinely-relevant tickets.

A confidence gate requires the winner's score to clear 0.70 **and** exceed
second place by 0.15. Below that, no winner is declared and triage falls back
to suggest-only. This is a deliberate safety feature: a wrong automated
assignment is worse than no assignment, because it routes work to the wrong
person silently. The thresholds were tuned on real voyage-3 embeddings against
an imbalanced-volume test case — a focused resolver with 2 tight tickets must
outrank a high-volume resolver with 4 loose ones. All three thresholds are
env-configurable. ([ADR-005](docs/decisions.md))

### `resolved_by` = assignee, not closer

In many Jira and GitHub workflows, one person closes everything. Crediting the
closer collapses all resolution signal onto that account and makes
`who_knows_about` useless. Both the GitHub and Jira mappers credit the
**assignee** — the person who owned the work. If there is no assignee, no
`resolved_by` edge is created; there is no closer fallback.
([schema-mapping.md](docs/schema-mapping.md))

### Auto-assign defaults off (`AUTO_ASSIGN=false`)

Triage always creates the Jira ticket and logs the suggested owner. With
`AUTO_ASSIGN=false` (the default), the ticket is left unassigned and the
suggestion is written into the description for a human to confirm. Setting
`AUTO_ASSIGN=true` enables automated assignment for confident decisions. The
capability is fully built and tested; opt-in is safer than opt-out for a system
acting on statistical signals. ([ADR-004](docs/decisions.md))

### MCP server as a thin proxy

The MCP server exposes four tools to AI agents (`search_brain`, `ask_brain`,
`get_entity_context`, `who_knows_about`) but holds no database connection.
Every tool call hits a brain-ai HTTP endpoint and zod-validates the response
before returning it. This keeps DB credentials, pgvector logic, and connection
pooling in one place (brain-ai) and keeps the MCP server stateless and
trivially restartable. The extra network hop is acceptable at this scale.
([ADR-003](docs/decisions.md))

### Embeddings: voyage-3, 1024 dimensions

The initial schema declared `vector(1536)` for OpenAI compatibility. At
integration time, voyage-3 outputs 1024-dim vectors. Migration
`003_embedding_dim.sql` alters the column. `VoyageEmbedder.MODEL` is the
single place the model name lives; embeddings are batched at 50 per API call.
([ADR-002](docs/decisions.md))

### Secrets in SSM; OIDC for CI/CD

`VOYAGE_API_KEY`, `ANTHROPIC_API_KEY`, the database URL, and webhook secrets
live in SSM Parameter Store and are fetched at Lambda cold start — not baked
into environment variables or code. The dashboard CI/CD role is an IAM role
assumable only by GitHub Actions on `main` via OIDC web identity; no static
access keys exist anywhere. The role carries a least-privilege inline policy:
`s3:PutObject`, `s3:DeleteObject`, `s3:ListBucket` on the dashboard bucket,
and `cloudfront:CreateInvalidation` on the distribution — nothing else.

### Idempotency

Every upsert uses `ON CONFLICT (source, external_id) DO UPDATE`. Webhooks
redeliver; queue jobs must be safe to run twice. The triage worker checks for
an existing `github_issue → triggered → jira_issue` edge before writing to
Jira — dedup-before-act, not create-then-dedupe.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Ingest service | TypeScript, Fastify v5, Zod, Pino |
| Worker / triage | TypeScript (same Lambda bundle as ingest) |
| Brain-AI service | Python, FastAPI, Pydantic, psycopg, voyageai, anthropic |
| MCP server | TypeScript, `@modelcontextprotocol/sdk`, Zod |
| Dashboard | React 18, Vite, Recharts, Zod |
| Database | Neon Postgres (serverless), pgvector extension |
| Infrastructure | AWS SAM, CloudFormation, Lambda, SQS, API Gateway, S3, CloudFront |
| CI/CD | GitHub Actions, OIDC (no static keys) |

---

## Engineering Practices

**Null safety at every boundary.** TypeScript runs with `strict: true`; Python
with `mypy --strict`. Every external input — webhook payload, Jira/GitHub API
response, brain-ai HTTP response, LLM output — crosses a Zod (TS) or Pydantic
(Python) validation boundary before use. `safeParse` returns a 400 with a
logged reason on invalid input and never crashes the process. LLM outputs are
treated as untrusted input.

**No SQL injection.** Parameterized queries only. String interpolation into SQL
is forbidden throughout the codebase.

**No N+1 queries.** Related nodes and edges are fetched in one query with joins
or `ANY($1)`. Embeddings batch at ≤50 per Voyage API call; independent async
calls use `Promise.all`.

**Structured logs.** Pino in TypeScript, structlog in Python. Every line
carries `requestId`; writes carry `source` and `externalId`. Errors surface
with context and are never swallowed.

**Tests on the scary parts.** Unit tests cover HMAC verification,
source→canonical schema mappers, `who_knows_about` scoring (including the
imbalanced-volume regression case), and graph-RAG answer assembly. The eval
suite in `services/brain-ai/evals/` runs in CI; a score regression requires a
written justification in the PR description.

---

## Running Locally

**Prerequisites:** Node 22, Python 3.11, a Neon database or local Postgres with
pgvector.

```bash
# 1. Copy and fill secrets
cp .env.example .env

# 2. Local Postgres (skip if using Neon)
docker run -d -p 5432:5432 \
  -e POSTGRES_DB=brain \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=dev \
  pgvector/pgvector:pg16

# 3. Migrations
for f in services/ingest/migrations/*.sql; do
  psql "$DATABASE_URL" -f "$f"
done

# 4. Ingest service
cd services/ingest && npm ci && npm run dev

# 5. Brain-AI service
cd services/brain-ai
pip install -r requirements.txt
uvicorn src.main:app --port 8000 --reload

# 6. Dashboard
cd dashboard && npm ci && npm run dev
```

The dashboard dev server proxies `/api/*` to `localhost:8000`; no CORS
configuration needed locally.

**Tests:**

```bash
cd services/ingest    && npm test
cd services/mcp-server && npm test
cd services/brain-ai  && pytest
```

---

## What I'd Add Next

**Persist triage outcomes.** The routing decision — suggested owner, confidence
score, whether it was accepted — is currently only in CloudWatch Logs. Writing
it to a `triage_events` table would let the dashboard surface routing history
and enable a feedback loop where accepted suggestions reinforce the model over
time.

**Cross-source identity resolution.** A person appears as separate `person`
nodes in GitHub and Jira (keyed by `(source, external_id)` independently). A
matching pass using email or display-name heuristics would merge them and make
`who_knows_about` scores reflect someone's full cross-tool history.

**Lazy-load Recharts.** The dashboard bundle is 585 kB (gzipped: 166 kB),
almost entirely Recharts. Dynamic `import()` on the chart panels would split
them into a separate chunk and improve initial load time.

**`html_url` in Ask source citations.** The `/ask` endpoint returns source
nodes with `key_properties` but not `html_url`, so GitHub issue deep links
can't be rendered on Ask result cards. Adding `html_url` to the
`SourceCitation` response model would complete the deep-link affordance across
all three query modes (Search and Who-Knows already have it).

**Tighten CORS.** brain-ai currently allows all origins to unblock the
CloudFront demo. Locking it to `https://d381mq73j71bl7.cloudfront.net` is a
one-line SSM update once the domain is stable.
