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
