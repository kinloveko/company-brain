import { z } from "zod";

// Tiny SQS message — a per-source locator, not the payload. The worker
// re-fetches fresh state from the source API using these fields. Keeping it
// minimal dodges the SQS 256KB limit and avoids processing a stale snapshot.

const JiraMessageSchema = z.object({
  source: z.literal("jira"),
  id: z.string().min(1),
});

// Issues event (x-github-event: issues). eventType defaults to "issue" for
// backward compat with in-flight messages enqueued before eventType was added.
const GithubIssueMessageSchema = z.object({
  source: z.literal("github"),
  eventType: z.literal("issue").default("issue"),
  repo: z.string().min(1),
  number: z.number().int().nonnegative(),
  // The webhook action (opened/closed/...) — drives triage (opened) and
  // resolved_by (closed). Fresh field values come from the re-fetch.
  action: z.string().min(1),
});

const GithubPullRequestMessageSchema = z.object({
  source: z.literal("github"),
  eventType: z.literal("pull_request"),
  repo: z.string().min(1),
  number: z.number().int().nonnegative(),
  action: z.string().min(1),
});

const GithubPrReviewMessageSchema = z.object({
  source: z.literal("github"),
  eventType: z.literal("pull_request_review"),
  repo: z.string().min(1),
  prNumber: z.number().int().nonnegative(),
  reviewId: z.number().int().nonnegative(),
});

// z.union (not discriminatedUnion) because three github variants share source.
// GithubIssueMessageSchema is first so legacy messages (no eventType field)
// match via the default and aren't rejected as unrecognised.
export const IngestMessageSchema = z.union([
  JiraMessageSchema,
  GithubIssueMessageSchema,
  GithubPullRequestMessageSchema,
  GithubPrReviewMessageSchema,
]);

export type IngestMessage = z.infer<typeof IngestMessageSchema>;
