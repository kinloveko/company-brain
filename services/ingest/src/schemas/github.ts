import { z } from "zod";

export const IssueEventSchema = z.object({
  action: z.string(),
  issue: z.object({
    id: z.number(),
    number: z.number(),
    title: z.string(),
    body: z.string().nullable(),
    html_url: z.string().url(),
    state: z.string(),
    assignee: z
      .object({
        id: z.number(),
        login: z.string(),
        avatar_url: z.string().url(),
      })
      .nullable(),
  }),
});

export type IssueEvent = z.infer<typeof IssueEventSchema>;
