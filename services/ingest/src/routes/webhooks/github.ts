import type { FastifyPluginAsync } from "fastify";
import { GithubAdapter } from "../../adapters/github.js";
import { db } from "../../db.js";
import { env } from "../../env.js";

const githubAdapter = new GithubAdapter(env.GITHUB_WEBHOOK_SECRET);

const HANDLED_ACTIONS = new Set([
  "opened", "edited", "closed", "reopened", "assigned", "unassigned",
]);

export const githubWebhookRoutes: FastifyPluginAsync = async (app) => {
  app.post("/webhooks/github", async (request, reply) => {
    const log = request.log.child({ source: "github" });

    // 1. HMAC verify — before any parsing
    const rawBody = (request as unknown as { rawBody: Buffer }).rawBody;
    if (!githubAdapter.verify(rawBody, request.headers)) {
      log.warn({ msg: "invalid signature" });
      return reply.status(401).send({ error: "invalid signature" });
    }

    // 2. Parse + validate
    const parsed = githubAdapter.parse(request.body);
    if (!parsed.success) {
      log.warn({ msg: "invalid payload", errors: parsed.errors });
      return reply.status(400).send({ error: "invalid payload" });
    }

    const { action } = parsed.data;
    const externalId = String(parsed.data.issue.id);
    log.info({ msg: "received", externalId, action });
    log.info({ msg: "validated", externalId, action });

    // 3. Ignore unhandled actions
    if (!HANDLED_ACTIONS.has(action)) {
      return reply.status(200).send({ ok: true });
    }

    // 4. Build graph + upsert in transaction
    const { nodes, edges } = githubAdapter.toGraph(parsed.data);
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
      log.info({ msg: "stored", externalId, action });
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
