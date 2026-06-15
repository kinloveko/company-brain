import type { FastifyPluginAsync } from "fastify";
import { JiraAdapter } from "../../adapters/jira.js";
import { env } from "../../env.js";
import { ingestQueue } from "../../queue/ingest-queue.js";

const jiraAdapter = new JiraAdapter(env.JIRA_WEBHOOK_SECRET);

const HANDLED_EVENTS = new Set(["jira:issue_created", "jira:issue_updated"]);

export const jiraWebhookRoutes: FastifyPluginAsync = async (app) => {
  app.post("/webhooks/jira", async (request, reply) => {
    const log = request.log.child({ source: "jira" });

    const rawBody = (request as unknown as { rawBody: Buffer }).rawBody;
    const query = request.query as Record<string, string | string[] | undefined>;
    if (!jiraAdapter.verify(rawBody, request.headers, query)) {
      log.warn({ msg: "invalid token" });
      return reply.status(401).send({ error: "invalid token" });
    }

    const parsed = jiraAdapter.parse(request.body);
    if (!parsed.success) {
      log.warn({ msg: "invalid payload", errors: parsed.errors });
      return reply.status(400).send({ error: "invalid payload" });
    }

    const { webhookEvent, issue } = parsed.data;
    const externalId = issue.id;
    log.info({ msg: "received", externalId, webhookEvent });
    log.info({ msg: "validated", externalId, webhookEvent });

    if (!HANDLED_EVENTS.has(webhookEvent)) {
      return reply.status(200).send({ ok: true });
    }

    const job = await ingestQueue.add("jira-issue", {
      source: "jira",
      externalId,
      raw: request.body,
    });

    log.info({ msg: "enqueued", externalId, webhookEvent, jobId: job.id });
    return reply.status(200).send({ ok: true });
  });
};
