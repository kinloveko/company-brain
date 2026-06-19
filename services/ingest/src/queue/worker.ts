import "../load-env.js";
import pino from "pino";
import { Worker } from "bullmq";
import type { IngestJobData } from "./ingest-queue.js";
import { redisConnection } from "./ingest-queue.js";
import { routeToAdapter } from "./route-adapter.js";
import { upsertGraph } from "../lib/upsert-graph.js";
import { env } from "../env.js";
import { createBrainClient } from "../lib/brain-client.js";
import { createJiraIssue } from "../lib/jira-client.js";
import { runAutoTriage, type TriageDeps } from "../lib/triage.js";
import { hasTriggered, recordTrigger } from "../lib/triage-store.js";
import { runAutoEmbed } from "../lib/embed.js";

const log = pino({ level: process.env["LOG_LEVEL"] ?? "info" });

const brain = createBrainClient(env.BRAIN_AI_URL);

function triageDeps(jobLog: pino.Logger): TriageDeps {
  return {
    whoKnows: (topic, opts) => brain.whoKnows(topic, opts),
    createIssue: (input) => createJiraIssue(input),
    hasTriggered,
    recordTrigger,
    autoAssign: env.AUTO_ASSIGN,
    confidenceMinScore: env.WHO_KNOWS_MIN_CONFIDENT_SCORE,
    confidenceMargin: env.WHO_KNOWS_CONFIDENT_MARGIN,
    log: jobLog,
  };
}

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

    const nodeIds = await upsertGraph(graph.nodes, graph.edges);

    // Auto-embed the upserted nodes so they're immediately visible to semantic
    // search. Best-effort, non-blocking — node is already stored.
    await runAutoEmbed(nodeIds, { embedNodes: brain.embedNodes, log: jobLog });

    // Auto-triage: newly opened GitHub issues only. Best-effort — never let a
    // triage failure fail the ingest job.
    if (source === "github") {
      try {
        jobLog.info({ msg: "triage.invoke", externalId });
        const outcome = await runAutoTriage(raw, triageDeps(jobLog));
        jobLog.info({ msg: "triage.outcome", outcome });
      } catch (err) {
        jobLog.error({ msg: "triage.unexpected_error", err });
      }
    }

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
