import "../load-env.js";
import pino from "pino";
import { Worker } from "bullmq";
import type { IngestJobData } from "./ingest-queue.js";
import { redisConnection } from "./ingest-queue.js";
import { routeToAdapter } from "./route-adapter.js";
import { upsertGraph } from "../lib/upsert-graph.js";

const log = pino({ level: process.env["LOG_LEVEL"] ?? "info" });

const worker = new Worker<IngestJobData>(
  "ingest",
  async (job) => {
    const { source, externalId, raw } = job.data;
    const jobLog = log.child({ jobId: job.id, source, externalId });
    jobLog.info({ msg: "processing" });

    const graph = routeToAdapter(source, raw);
    if (graph === null) {
      jobLog.warn({ msg: "unknown source or invalid payload, skipping" });
      return;
    }

    await upsertGraph(graph.nodes, graph.edges);
    jobLog.info({ msg: "done" });
  },
  { connection: redisConnection },
);

worker.on("failed", (job, err) => {
  log.error({
    msg: "failed",
    jobId: job?.id,
    source: job?.data.source,
    externalId: job?.data.externalId,
    err,
  });
});

log.info({ msg: "worker started", queue: "ingest" });
