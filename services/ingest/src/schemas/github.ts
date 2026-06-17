import { z } from "zod";

const GithubUserSchema = z.object({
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
  // The actor who triggered the event — the closer on a "closed" action.
  sender: GithubUserSchema.nullable().optional(),
});

export type IssueEvent = z.infer<typeof IssueEventSchema>;
export type GithubUser = z.infer<typeof GithubUserSchema>;
