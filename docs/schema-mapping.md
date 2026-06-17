# Source → Graph Schema Mapping

Canonical mapping from each source's webhook/API payload to node types and
edges in the `nodes` / `edges` tables.

---

## GitHub

| Event type | Trigger actions | Nodes produced | Edges |
|---|---|---|---|
| `issues` | `opened`, `edited`, `closed`, `reopened`, `assigned`, `unassigned` | `issue` (the issue), `person` (assignee, if present), `person` (closer, on resolve) | `issue` → `assigned_to` → `person`, `issue` → `resolved_by` → `person` |

**`resolved_by`** is created on `action === "closed"` for a plain issue (no
`merged` field), or for a PR only when `merged === true`. A PR closed without
merging is abandoned, not resolved, and produces no edge. The target is the
event's `sender` (the closer), which may differ from the assignee. Skipped when
`sender` is absent.

**Node fields:**

| Node type | `label` | Notable `properties` keys |
|---|---|---|
| `issue` | `issue.title` | `number`, `html_url`, `state`, `body` |
| `person` | `login` (assignee or sender) | `login`, `avatar_url` |

---

## Jira (planned — Milestone 2)

| Event type | Trigger | Nodes produced | Edges |
|---|---|---|---|
| `jira:issue_created` / `jira:issue_updated` | issue webhook | `issue` (the ticket), `person` (assignee), `person` (reporter), `person` (resolver, on done transition) | `issue` → `assigned_to` → `person`, `issue` → `reported_by` → `person`, `issue` → `resolved_by` → `person` |

**`resolved_by`** is created on `jira:issue_updated` when the issue's
`status.statusCategory.key === "done"`. The target is the webhook's top-level
`user` (the actor who triggered the transition). Skipped when `user` is absent
or the status is not in the done category.

**Node fields:**

| Node type | `label` | Notable `properties` keys |
|---|---|---|
| `issue` | `issue.fields.summary` | `key`, `status`, `priority`, `description` |
| `person` | `displayName` (assignee, reporter, or resolver) | `accountId`, `emailAddress`, `avatarUrls` |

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
