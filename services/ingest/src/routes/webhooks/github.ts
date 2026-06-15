import type { FastifyPluginAsync } from "fastify";
import { GithubAdapter } from "../../adapters/github.js";
import { env } from "../../env.js";
import { ingestQueue } from "../../queue/ingest-queue.js";

const githubAdapter = new GithubAdapter(env.GITHUB_WEBHOOK_SECRET);

const HANDLED_ACTIONS = new Set([
  "opened",
  "edited",
  "closed",
  "reopened",
  "assigned",
  "unassigned",
]);

export const githubWebhookRoutes: FastifyPluginAsync = async (app) => {
  app.post("/webhooks/github", async (request, reply) => {
    const log = request.log.child({ source: "github" });

    const rawBody = (request as unknown as { rawBody: Buffer }).rawBody;
    if (!githubAdapter.verify(rawBody, request.headers)) {
      log.warn({ msg: "invalid signature" });
      return reply.status(401).send({ error: "invalid signature" });
    }

    const parsed = githubAdapter.parse(request.body);
    if (!parsed.success) {
      log.warn({ msg: "invalid payload", errors: parsed.errors });
      return reply.status(400).send({ error: "invalid payload" });
    }

    const { action } = parsed.data;
    const externalId = String(parsed.data.issue.id);
    log.info({ msg: "received", externalId, action });
    log.info({ msg: "validated", externalId, action });

    if (!HANDLED_ACTIONS.has(action)) {
      return reply.status(200).send({ ok: true });
    }

    const job = await ingestQueue.add("github-issue", {
      source: "github",
      externalId,
      raw: request.body,
    });

    log.info({ msg: "enqueued", externalId, action, jobId: job.id });
    return reply.status(200).send({ ok: true });
  });
};
