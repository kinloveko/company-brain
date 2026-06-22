import { IssueEventSchema } from "../schemas/github.js";
import type { PersonRank, WhoKnowsOptions } from "./brain-client.js";
import type {
  CreateJiraIssueInput,
  CreateJiraIssueResult,
} from "./jira-client.js";

// ── confidence gate (relevance-sum scale) ─────────────────────────────────────
// Scores are sums of above-threshold cosine similarities (content relevance).
// Confident = top clears minScore AND beats #2 by at least margin. A lone
// qualifier is confident only if its summed relevance clears minScore — one
// ticket grazing the relevance bar is not enough to auto-assign.

export function confidentWinner(
  ranked: PersonRank[],
  minScore: number,
  margin: number,
): PersonRank | null {
  const top = ranked[0];
  if (top === undefined || top.score < minScore) return null;
  const second = ranked[1];
  if (second !== undefined && top.score - second.score < margin) return null;
  return top;
}

// ── dependencies (injected for testability) ───────────────────────────────────

export interface TriageLogger {
  info(obj: object): void;
  warn(obj: object): void;
  error(obj: object): void;
}

export interface TriageDeps {
  whoKnows(topic: string, opts?: WhoKnowsOptions): Promise<PersonRank[]>;
  createIssue(input: CreateJiraIssueInput): Promise<CreateJiraIssueResult>;
  hasTriggered(githubExternalId: string): Promise<boolean>;
  recordTrigger(
    githubExternalId: string,
    jiraKey: string,
    summary: string,
  ): Promise<void>;
  autoAssign: boolean;
  confidenceMinScore: number;
  confidenceMargin: number;
  log: TriageLogger;
}

export type TriageOutcome =
  | { action: "skipped"; reason: string }
  | { action: "assigned"; key: string; assignee: string }
  | { action: "suggested"; key: string; suggestedOwner: string | null };

const TRIAGE_FLAG = "No confident owner — needs manual triage";

// ── orchestrator ──────────────────────────────────────────────────────────────
// observe -> decide -> act. Never throws: triage is best-effort augmentation
// and must not fail the core ingest job.

export async function runAutoTriage(
  raw: unknown,
  deps: TriageDeps,
): Promise<TriageOutcome> {
  // OBSERVE — only newly opened GitHub issues.
  const parsed = IssueEventSchema.safeParse(raw);
  if (!parsed.success) {
    return { action: "skipped", reason: "invalid-payload" };
  }
  const event = parsed.data;
  if (event.action !== "opened") {
    return { action: "skipped", reason: "not-opened" };
  }

  const issue = event.issue;
  const githubExternalId = String(issue.id);
  const summary = issue.title;
  const body = issue.body ?? "";

  deps.log.info({ msg: "triage.start", githubExternalId, summary });

  // IDEMPOTENCY — checked BEFORE any Jira write so a redelivered webhook
  // never creates the ticket in the first place.
  try {
    if (await deps.hasTriggered(githubExternalId)) {
      deps.log.info({ msg: "triage.skip_already_triggered", githubExternalId });
      return { action: "skipped", reason: "already-triggered" };
    }
  } catch (err) {
    deps.log.error({
      msg: "triage.has_triggered_failed",
      githubExternalId,
      err,
    });
    return { action: "skipped", reason: "idempotency-check-failed" };
  }

  // DECIDE — rank proven resolvers (resolved_by history only).
  let ranked: PersonRank[];
  try {
    ranked = await deps.whoKnows(`${summary}\n\n${body}`, {
      relation: "resolved_by",
    });
  } catch (err) {
    deps.log.error({ msg: "triage.who_knows_failed", githubExternalId, err });
    return { action: "skipped", reason: "decide-failed" };
  }

  const winner = confidentWinner(
    ranked,
    deps.confidenceMinScore,
    deps.confidenceMargin,
  );
  const isJiraPerson = winner !== null && winner.person.source === "jira";
  const willAssign = deps.autoAssign && winner !== null && isJiraPerson;

  deps.log.info({
    msg: "triage.decision",
    githubExternalId,
    candidates: ranked.length,
    topScore: ranked[0]?.score ?? 0,
    winner: winner?.person.label ?? null,
    confident: winner !== null,
    willAssign,
  });

  // Compose description with a flag explaining the disposition.
  let prefix: string;
  if (winner === null) {
    prefix = `${TRIAGE_FLAG}.`;
  } else if (willAssign) {
    prefix = `Auto-assigned to ${winner.person.label}.`;
  } else if (!deps.autoAssign) {
    prefix = `Suggested owner: ${winner.person.label} (auto-assign disabled).`;
  } else {
    // confident but the winner has no Jira identity to assign to
    prefix = `Suggested owner ${winner.person.label} has no Jira identity — assign manually.`;
  }
  const description = `${prefix}\n\n${body}`;

  // ACT — create the ticket (assigned only when all gates pass).
  const input: CreateJiraIssueInput = willAssign
    ? { summary, description, assigneeAccountId: winner.person.external_id }
    : { summary, description };

  let result: CreateJiraIssueResult;
  try {
    result = await deps.createIssue(input);
  } catch (err) {
    deps.log.error({ msg: "triage.create_issue_threw", githubExternalId, err });
    return { action: "skipped", reason: "create-failed" };
  }
  if (!result.ok) {
    deps.log.error({
      msg: "triage.create_issue_failed",
      githubExternalId,
      status: result.status,
      detail: result.message,
    });
    return { action: "skipped", reason: "create-failed" };
  }

  // Record the triggered edge so future redeliveries short-circuit.
  try {
    await deps.recordTrigger(githubExternalId, result.key, summary);
  } catch (err) {
    // Ticket exists but the edge didn't persist — log loudly; a redelivery
    // could re-create. Surfaced, not swallowed silently.
    deps.log.error({
      msg: "triage.record_trigger_failed",
      githubExternalId,
      jiraKey: result.key,
      err,
    });
  }

  if (willAssign && winner !== null) {
    deps.log.info({
      msg: "triage.assigned",
      githubExternalId,
      jiraKey: result.key,
      assignee: winner.person.label,
    });
    return {
      action: "assigned",
      key: result.key,
      assignee: winner.person.external_id,
    };
  }

  deps.log.info({
    msg: "triage.suggested",
    githubExternalId,
    jiraKey: result.key,
    suggestedOwner: winner?.person.label ?? null,
    autoAssign: deps.autoAssign,
  });
  return {
    action: "suggested",
    key: result.key,
    suggestedOwner: winner?.person.label ?? null,
  };
}
