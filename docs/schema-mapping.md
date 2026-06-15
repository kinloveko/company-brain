# Source → Graph Schema Mapping

Canonical mapping from each source's webhook/API payload to node types and
edges in the `nodes` / `edges` tables.

---

## GitHub

| Event type | Trigger actions | Nodes produced | Edge |
|---|---|---|---|
| `issues` | `opened`, `edited`, `closed`, `reopened`, `assigned`, `unassigned` | `issue` (the issue), `person` (assignee, if present) | `issue` → `assigned_to` → `person` |

**Node fields:**

| Node type | `label` | Notable `properties` keys |
|---|---|---|
| `issue` | `issue.title` | `number`, `html_url`, `state`, `body` |
| `person` | `assignee.login` | `login`, `avatar_url` |

---

## Jira (planned — Milestone 2)

| Event type | Trigger | Nodes produced | Edges |
|---|---|---|---|
| `jira:issue_created` / `jira:issue_updated` | issue webhook | `issue` (the ticket), `person` (assignee), `person` (reporter) | `issue` → `assigned_to` → `person`, `issue` → `reported_by` → `person` |

**Node fields:**

| Node type | `label` | Notable `properties` keys |
|---|---|---|
| `issue` | `issue.fields.summary` | `key`, `status`, `priority`, `description` |
| `person` | `fields.assignee.displayName` | `accountId`, `emailAddress`, `avatarUrls` |

---

## Google Calendar (planned — Milestone 2)

| Event type | Trigger | Nodes produced | Edges |
|---|---|---|---|
| push notification (Events resource) | `updated` | `meeting` (the calendar event), `person` per attendee | `meeting` → `attended_by` → `person` |

**Node fields:**

| Node type | `label` | Notable `properties` keys |
|---|---|---|
| `meeting` | `event.summary` | `start`, `end`, `htmlLink`, `status` |
| `person` | `attendee.displayName \|\| attendee.email` | `email`, `responseStatus` |

---

## Identity resolution

`person` nodes are keyed by `(source, external_id)` per source independently:

| Source | `external_id` for a person |
|---|---|
| GitHub | `user.id` (integer) |
| Jira | `accountId` (string) |
| Google Calendar | `attendee.email` |

Cross-source deduplication (e.g., the same human appearing as a GitHub user
and a Jira account) is **deferred**. A future identity resolution pass will
match persons across sources using email or display name heuristics and merge
their nodes. Until then, one human may have up to three `person` nodes, one
per source.
