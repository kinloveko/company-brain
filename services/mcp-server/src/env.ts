import { z } from "zod";

const EnvSchema = z.object({
  BRAIN_AI_URL: z
    .string()
    .url()
    .default("http://localhost:8000")
    .transform((u) => u.replace(/\/+$/, "")),
});

export const env = EnvSchema.parse(process.env);
