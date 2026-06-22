import { z } from "zod";

// Tiny SQS message — a per-source locator, not the payload. The worker
// re-fetches fresh state from the source API using these fields. Keeping it
// minimal dodges the SQS 256KB limit and avoids processing a stale snapshot.
export const IngestMessageSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("jira"), id: z.string().min(1) }),
  z.object({
    source: z.literal("github"),
    repo: z.string().min(1),
    number: z.number().int().nonnegative(),
    // The webhook action (opened/closed/...) — drives triage (opened) and
    // resolved_by (closed). Fresh field values come from the re-fetch.
    action: z.string().min(1),
  }),
]);

export type IngestMessage = z.infer<typeof IngestMessageSchema>;
