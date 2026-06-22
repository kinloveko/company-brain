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
