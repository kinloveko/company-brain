import { z } from "zod";

export const GithubUserSchema = z.object({
  id: z.number(),
  login: z.string(),
  avatar_url: z.string().url(),
});

export const IssueEventSchema = z.object({
  action: z.string(),
  issue: z.object({
    id: z.number(),
    number: z.number(),
    title: z.string(),
    body: z.string().nullable(),
    html_url: z.string().url(),
    state: z.string(),
    // Present only on pull_request payloads; absent on plain issues. Its
    // presence distinguishes a PR (resolve only when merged) from an issue
    // (close is the resolve signal).
    merged: z.boolean().optional(),
    assignee: GithubUserSchema.nullable(),
  }),
  // Identifies the repo for the re-fetch locator ({repo, number}). Optional in
  // the type so the mapper/tests don't need it; the receiver requires it.
  repository: z.object({ full_name: z.string() }).optional(),
  // The actor who triggered the event — the closer on a "closed" action.
  sender: GithubUserSchema.nullable().optional(),
});

export type IssueEvent = z.infer<typeof IssueEventSchema>;
export type GithubUser = z.infer<typeof GithubUserSchema>;

// Shape returned by GET /repos/{repo}/issues/{number} (re-fetch). resolved_by
// credits the assignee (re-fetchable), so the closer is not needed.
export const GithubRestIssueSchema = z.object({
  id: z.number(),
  number: z.number(),
  title: z.string(),
  body: z.string().nullable(),
  html_url: z.string().url(),
  state: z.string(),
  assignee: GithubUserSchema.nullable(),
});

export type GithubRestIssue = z.infer<typeof GithubRestIssueSchema>;

// Webhook payload for x-github-event: pull_request. PR data is under
// pull_request (not issue), so this is a distinct schema from IssueEventSchema.
export const PullRequestEventSchema = z.object({
  action: z.string(),
  pull_request: z.object({
    id: z.number(),
    number: z.number(),
    title: z.string(),
    body: z.string().nullable(),
    html_url: z.string().url(),
    state: z.string(),
    merged: z.boolean().nullable(),
    user: GithubUserSchema,
  }),
  repository: z.object({ full_name: z.string() }),
});

export type PullRequestEvent = z.infer<typeof PullRequestEventSchema>;

// Webhook payload for x-github-event: pull_request_review.
export const PullRequestReviewEventSchema = z.object({
  action: z.string(),
  review: z.object({
    id: z.number(),
    user: GithubUserSchema,
    state: z.string(),
  }),
  pull_request: z.object({
    id: z.number(),
    number: z.number(),
  }),
  repository: z.object({ full_name: z.string() }),
});

export type PullRequestReviewEvent = z.infer<typeof PullRequestReviewEventSchema>;

// Shape returned by GET /repos/{repo}/pulls/{number}.
export const GithubRestPullRequestSchema = z.object({
  id: z.number(),
  number: z.number(),
  title: z.string(),
  body: z.string().nullable(),
  html_url: z.string().url(),
  state: z.string(),
  merged: z.boolean().nullable(),
  user: GithubUserSchema,
});

export type GithubRestPullRequest = z.infer<typeof GithubRestPullRequestSchema>;

// Shape returned by GET /repos/{repo}/pulls/{number}/reviews/{review_id}.
export const GithubRestPullRequestReviewSchema = z.object({
  id: z.number(),
  user: GithubUserSchema,
  state: z.string(),
});

export type GithubRestPullRequestReview = z.infer<typeof GithubRestPullRequestReviewSchema>;
