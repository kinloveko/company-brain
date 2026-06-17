import { z } from "zod";

const PersonSchema = z.object({
  accountId: z.string(),
  displayName: z.string(),
  emailAddress: z.string().optional(),
  avatarUrls: z.record(z.string(), z.string()).optional(),
});

export const JiraIssueEventSchema = z.object({
  webhookEvent: z.string(),
  // The actor who triggered the webhook — the resolver on a done transition.
  user: PersonSchema.nullable().optional(),
  issue: z.object({
    id: z.string(),
    key: z.string(),
    fields: z.object({
      summary: z.string(),
      description: z.string().nullable().optional(),
      status: z.object({
        name: z.string(),
        // statusCategory.key is "new" | "indeterminate" | "done".
        statusCategory: z.object({ key: z.string() }).optional(),
      }),
      priority: z.object({ name: z.string() }).nullable().optional(),
      assignee: PersonSchema.nullable(),
      reporter: PersonSchema.nullable(),
    }),
  }),
});

export type JiraIssueEvent = z.infer<typeof JiraIssueEventSchema>;
export type JiraPerson = z.infer<typeof PersonSchema>;
