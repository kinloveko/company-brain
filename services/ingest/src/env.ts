import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),
  DATABASE_URL: z.string().url(),
  GITHUB_WEBHOOK_SECRET: z.string().min(1),
  JIRA_WEBHOOK_SECRET: z.string().min(1),
  BRAIN_AI_URL: z.string().url().default("http://localhost:8000"),
  // SQS queue the receiver enqueues to and the worker consumes. Optional so the
  // process can boot without it (e.g. health only); the queue client fails
  // fast with a clear error if an enqueue/consume is attempted without it.
  SQS_QUEUE_URL: z.string().url().optional(),
  AWS_REGION: z.string().min(1).default("ap-southeast-1"),
  // Override the SQS endpoint for local dev against LocalStack.
  SQS_ENDPOINT: z.string().url().optional(),
  // Read-only-on-issues GitHub PAT used to RE-FETCH issue state in the worker
  // (tiny SQS message carries only {repo, number, action}). Injected from SSM
  // in deploy; optional locally.
  GITHUB_API_TOKEN: z.string().optional(),
  // Master switch for auto-triage assignment. Suggest-only (false) is the
  // safe default — see docs/decisions.md. z.coerce.boolean() is unsafe here
  // ("false" would coerce to true), so accept an explicit literal.
  AUTO_ASSIGN: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  // who_knows confidence gate (similarity-sum scale). A winner is confident
  // only if its summed relevance clears MIN_CONFIDENT_SCORE and beats #2 by
  // CONFIDENT_MARGIN. Tuned on real voyage-3 sims: genuine experts score
  // 1.2–1.5; one ticket grazing the 0.40 relevance bar (sum 0.40) must NOT
  // clear 0.70, so a single weak match can't trigger auto-assign.
  WHO_KNOWS_MIN_CONFIDENT_SCORE: z.coerce.number().default(0.7),
  WHO_KNOWS_CONFIDENT_MARGIN: z.coerce.number().default(0.15),
});

const result = schema.safeParse(process.env);

if (!result.success) {
  console.error(
    JSON.stringify({
      level: "fatal",
      source: "ingest",
      msg: "Invalid environment variables",
      errors: result.error.flatten().fieldErrors,
    }),
  );
  process.exit(1);
}

export const env = result.data;
