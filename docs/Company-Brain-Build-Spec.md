# Company Brain — Build Spec

## Overview

Company Brain syncs GitHub, Jira, Google Calendar data via webhooks + polling APIs into Postgres-based knowledge graph. Exposes graph via MCP server for AI agent queries. Surfaces insights on React dashboard.

Side project. Code quality part of deliverable.

---

## Milestone 1 — Data Model + Ingest Scaffold

### Goal

Stand up Postgres schema + running Fastify service that accepts/validates inbound data. No webhook logic yet — just foundation everything else builds on.

### Data Model

Two tables only. Don't add tables without spec update.

#### `nodes`

Represents any entity: GitHub PR, Jira issue, calendar event, person.

| Column        | Type                                 | Notes                                            |
| ------------- | ------------------------------------ | ------------------------------------------------ |
| `id`          | `uuid` PRIMARY KEY                   | `gen_random_uuid()`                              |
| `source`      | `text` NOT NULL                      | `github`, `jira`, `gcal`                         |
| `external_id` | `text` NOT NULL                      | ID from originating system                       |
| `type`        | `text` NOT NULL                      | `pull_request`, `issue`, `event`, `person`, etc. |
| `label`       | `text` NOT NULL                      | Human-readable name/title                        |
| `properties`  | `jsonb` NOT NULL DEFAULT '{}'        | Arbitrary source-specific fields                 |
| `embedding`   | `vector(1536)` NULL                  | Populated by brain-ai service                    |
| `created_at`  | `timestamptz` NOT NULL DEFAULT now() |                                                  |
| `updated_at`  | `timestamptz` NOT NULL DEFAULT now() |                                                  |

Unique constraint: `(source, external_id)` — enables idempotent upserts.
Index on `(source, type)` for filtered queries.

#### `edges`

Directed relationship between two nodes.

| Column       | Type                                                   | Notes                                                     |
| ------------ | ------------------------------------------------------ | --------------------------------------------------------- |
| `id`         | `uuid` PRIMARY KEY                                     | `gen_random_uuid()`                                       |
| `from_id`    | `uuid` NOT NULL REFERENCES nodes(id) ON DELETE CASCADE |                                                           |
| `to_id`      | `uuid` NOT NULL REFERENCES nodes(id) ON DELETE CASCADE |                                                           |
| `relation`   | `text` NOT NULL                                        | `authored`, `reviewed`, `references`, `assigned_to`, etc. |
| `properties` | `jsonb` NOT NULL DEFAULT '{}'                          |                                                           |
| `created_at` | `timestamptz` NOT NULL DEFAULT now()                   |                                                           |

Index on `(from_id, relation)` and `(to_id, relation)` for graph traversal.

### Migration

Single file: `services/ingest/migrations/001_initial_schema.sql`

Requires `pgvector` extension (`CREATE EXTENSION IF NOT EXISTS vector`).

### Ingest Service (`services/ingest`)

- TypeScript, Fastify v5, strict mode, ESM
- `GET /health` → `200 { status: "ok" }`
- Pino structured JSON logging (`requestId`, `source` on every line)
- Zod env validation at startup — `PORT`, `LOG_LEVEL`, `DATABASE_URL`
- ESLint (flat config) + Prettier

No webhook receivers this milestone.

### Definition of Done

1. `tsc --noEmit` passes, zero errors
2. ESLint passes, zero errors
3. `GET /health` returns `200 { status: "ok" }`
4. Migration file runs clean against fresh Postgres instance
5. `nodes` and `edges` tables exist w/ correct columns, constraints, indexes