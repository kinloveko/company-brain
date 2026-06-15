import { Queue } from "bullmq";
import { env } from "../env.js";

export interface IngestJobData {
  source: string;
  externalId: string;
  raw: unknown;
}

function parseRedisUrl(url: string): { host: string; port: number; password?: string; maxRetriesPerRequest: null } {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    maxRetriesPerRequest: null,
  };
}

export const redisConnection = parseRedisUrl(env.REDIS_URL);

export const ingestQueue = new Queue<IngestJobData>("ingest", {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: { count: 100 },
    removeOnFail: false,
  },
});
