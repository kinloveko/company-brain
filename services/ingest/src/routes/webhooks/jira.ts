import type { FastifyPluginAsync } from "fastify";
import { JiraAdapter } from "../../adapters/jira.js";
import { db } from "../../db.js";
import { env } from "../../env.js";

const jiraAdapter = new JiraAdapter(env.JIRA_WEBHOOK_SECRET);

const HANDLED_EVENTS = new Set(["jira:issue_created", "jira:issue_updated"]);

export const jiraWebhookRoutes: FastifyPluginAsync = async (app) => {
  app.post("/webhooks/jira", async (request, reply) => {
    const log = request.log.child({ source: "jira" });

    // 1. Token verify — query param, not header (Jira Cloud auth pattern)
    const rawBody = (request as unknown as { rawBody: Buffer }).rawBody;
    const query = request.query as Record<string, string | string[] | undefined>;
    if (!jiraAdapter.verify(rawBody, request.headers, query)) {
      log.warn({ msg: "invalid token" });
      return reply.status(401).send({ error: "invalid token" });
    }

    // 2. Parse + validate
    const parsed = jiraAdapter.parse(request.body);
    if (!parsed.success) {
      log.warn({ msg: "invalid payload", errors: parsed.errors });
      return reply.status(400).send({ error: "invalid payload" });
    }

    const { webhookEvent, issue } = parsed.data;
    const externalId = issue.id;
    log.info({ msg: "received", externalId, webhookEvent });
    log.info({ msg: "validated", externalId, webhookEvent });

    // 3. Ignore unhandled events
    if (!HANDLED_EVENTS.has(webhookEvent)) {
      return reply.status(200).send({ ok: true });
    }

    // 4. Build graph + upsert in transaction
    const { nodes, edges } = jiraAdapter.toGraph(parsed.data);
    const client = await db.connect();
    try {
      await client.query("BEGIN");

      const uuidByExternalId = new Map<string, string>();
      for (const node of nodes) {
        const { rows } = await client.query<{ id: string }>(
          `INSERT INTO nodes (source, external_id, type, label, properties)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (source, external_id)
           DO UPDATE SET label = EXCLUDED.label, properties = EXCLUDED.properties, updated_at = now()
           RETURNING id`,
          [node.source, node.externalId, node.type, node.label, JSON.stringify(node.properties)],
        );
        const id = rows[0]?.id;
        if (id === undefined) throw new Error(`node upsert returned no id for externalId=${node.externalId}`);
        uuidByExternalId.set(node.externalId, id);
      }

      for (const edge of edges) {
        const fromId = uuidByExternalId.get(edge.fromExternalId);
        const toId = uuidByExternalId.get(edge.toExternalId);
        if (fromId === undefined || toId === undefined) {
          throw new Error(`edge references unknown externalId: ${edge.fromExternalId} → ${edge.toExternalId}`);
        }
        await client.query(
          `INSERT INTO edges (from_id, to_id, type)
           VALUES ($1, $2, $3)
           ON CONFLICT (from_id, to_id, type) DO NOTHING`,
          [fromId, toId, edge.type],
        );
      }

      await client.query("COMMIT");
      log.info({ msg: "stored", externalId, webhookEvent });
    } catch (err) {
      await client.query("ROLLBACK");
      log.error({ msg: "upsert failed", externalId, err });
      return reply.status(500).send({ error: "internal error" });
    } finally {
      client.release();
    }

    return reply.status(200).send({ ok: true });
  });
};
