# Source → Graph Schema Mapping

Canonical mapping: each source's webhook/API payload → node types + edges in `nodes` / `edges` tables.

---

## GitHub

| Event type | Trigger actions | Nodes produced | Edges |
|---|---|---|---|
| `issues` | `opened`, `edited`, `closed`, `reopened`, `assigned`, `unassigned` | `issue` (the issue), `person` (assignee, if present) | `issue` → `assigned_to` → `person`, `issue` → `resolved_by` → `person` |

**`resolved_by`**: created on `action === "closed"` for plain issue (no
`merged` field), or PR only when `merged === true`. PR closed unmerged =
abandoned, not resolved — no edge. Target = **assignee** — owned work —
**consistent w/ Jira, not closer** (crediting closer collapses all
resolutions onto whoever closes issues, same volume-bias). Skipped if no
assignee; no closer fallback.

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

**`resolved_by`**: created on `jira:issue_updated` when issue's
`status.statusCategory.key === "done"`. Target = **`fields.assignee`** —
owner of work — **not** webhook actor (`user`). Many workflows: single
lead/admin performs every Done transition — actor would attribute all
resolutions to one account, break `who_knows_about`; assignee = real signal.
Skipped if no assignee, or status not done category.

**Node fields:**

| Node type | `label` | Notable `properties` keys |
|---|---|---|
| `issue` | `issue.fields.summary` | `key`, `status`, `priority`, `description` |
| `person` | `displayName` (assignee, reporter, or resolver) | `accountId`, `emailAddress`, `avatarUrls` |

---

## Google Calendar (descoped from deploy)

> Descoped from deploy build (GitHub + Jira only). Adapter/poller code
> removed, preserved in git history; source-adapter pattern supports
> re-adding. Mapping kept below for reference.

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

`person` nodes keyed by `(source, external_id)`, per source independently:

| Source | `external_id` for a person |
|---|---|
| GitHub | `user.id` (integer) |
| Jira | `accountId` (string) |
| Google Calendar | `attendee.email` |

Cross-source dedup (e.g. same human as GitHub user + Jira account) —
**deferred**. Future identity resolution pass: match persons across sources
via email/display-name heuristics, merge nodes. Until then: one human may
hold up to three `person` nodes, one per source.