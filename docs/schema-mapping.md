# Source → Graph Schema Mapping

Canonical mapping from each source's webhook/API payload to node types and
edges in the `nodes` / `edges` tables.

---

## GitHub

| Event type | Trigger actions | Nodes produced | Edges |
|---|---|---|---|
| `issues` | `opened`, `edited`, `closed`, `reopened`, `assigned`, `unassigned` | `issue` (the issue), `person` (assignee, if present) | `issue` → `assigned_to` → `person`, `issue` → `resolved_by` → `person` |

**`resolved_by`** is created on `action === "closed"` for a plain issue (no
`merged` field), or for a PR only when `merged === true`. A PR closed without
merging is abandoned, not resolved, and produces no edge. The target is the
**assignee** — who owned the work — **consistent with Jira and not the closer**
(crediting the closer would collapse all resolutions onto whoever closes
issues, the same volume-bias). Skipped when there is no assignee; there is no
closer fallback.

**Node fields:**

| Node type | `label` | Notable `properties` keys |
|---|---|---|
| `issue` | `issue.title` | `number`, `html_url`, `state`, `body` |
| `person` | `assignee.login` | `login`, `avatar_url` |

---

## Jira (planned — Milestone 2)

| Event type | Trigger | Nodes produced | Edges |
|---|---|---|---|
| `jira:issue_created` / `jira:issue_updated` | issue webhook | `issue` (the ticket), `person` (assignee), `person` (reporter), `person` (resolver, on done transition) | `issue` → `assigned_to` → `person`, `issue` → `reported_by` → `person`, `issue` → `resolved_by` → `person` |

**`resolved_by`** is created on `jira:issue_updated` when the issue's
`status.statusCategory.key === "done"`. The target is **`fields.assignee`** —
the person who owned the work — **not** the webhook actor (`user`). In many
workflows a single lead/admin performs every Done transition, so the actor
would attribute all resolutions to one account and make `who_knows_about`
useless; the assignee is the meaningful signal. Skipped when there is no
assignee, or the status is not in the done category.

**Node fields:**

| Node type | `label` | Notable `properties` keys |
|---|---|---|
| `issue` | `issue.fields.summary` | `key`, `status`, `priority`, `description` |
| `person` | `displayName` (assignee, reporter, or resolver) | `accountId`, `emailAddress`, `avatarUrls` |

---

## Google Calendar (descoped from deploy)

> Descoped from the deploy build (GitHub + Jira only). The adapter/poller code is
> removed but preserved in git history; the source-adapter pattern supports
> re-adding it. Mapping retained below for reference.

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
