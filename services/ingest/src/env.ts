import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  GITHUB_WEBHOOK_SECRET: z.string().min(1),
  JIRA_WEBHOOK_SECRET: z.string().min(1),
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
