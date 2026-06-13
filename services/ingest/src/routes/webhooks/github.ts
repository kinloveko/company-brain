import type { FastifyPluginAsync } from "fastify";
import { db } from "../../db.js";
import { env } from "../../env.js";
import { mapIssueEvent } from "../../lib/github-mapper.js";
import { verifyGithubSignature } from "../../lib/hmac.js";
import { IssueEventSchema } from "../../schemas/github.js";

const HANDLED_ACTIONS = new Set([
  "opened", "edited", "closed", "reopened", "assigned", "unassigned",
]);

export const githubWebhookRoutes: FastifyPluginAsync = async (app) => {
  app.post("/webhooks/github", async (request, reply) => {
    const log = request.log.child({ source: "github" });

    // 1. HMAC verify — before any parsing
    const sigHeader = request.headers["x-hub-signature-256"];
    if (typeof sigHeader !== "string") {
      log.warn({ msg: "missing signature" });
      return reply.status(401).send({ error: "missing signature" });
    }
    const rawBody = (request as unknown as { rawBody: Buffer }).rawBody;
    if (!verifyGithubSignature(env.GITHUB_WEBHOOK_SECRET, rawBody, sigHeader)) {
      log.warn({ msg: "invalid signature" });
      return reply.status(401).send({ error: "invalid signature" });
    }

    // 2. Zod parse
    const parsed = IssueEventSchema.safeParse(request.body);
    if (!parsed.success) {
      log.warn({ msg: "invalid payload", errors: parsed.error.flatten().fieldErrors });
      return reply.status(400).send({ error: "invalid payload" });
    }
    const { action, issue } = parsed.data;
    const externalId = String(issue.id);
    log.info({ msg: "received", externalId, action });
    log.info({ msg: "validated", externalId, action });

    // 3. Ignore unhandled actions
    if (!HANDLED_ACTIONS.has(action)) {
      return reply.status(200).send({ ok: true });
    }

    // 4. Upsert in transaction
    const { issueNode, personNode, edge } = mapIssueEvent(parsed.data);
    const client = await db.connect();
    try {
      await client.query("BEGIN");

      const { rows: issueRows } = await client.query<{ id: string }>(
        `INSERT INTO nodes (source, external_id, type, label, properties)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (source, external_id)
         DO UPDATE SET label = EXCLUDED.label, properties = EXCLUDED.properties, updated_at = now()
         RETURNING id`,
        [issueNode.source, issueNode.externalId, issueNode.type, issueNode.label, JSON.stringify(issueNode.properties)],
      );
      const issueNodeId = issueRows[0]?.id;
      if (issueNodeId === undefined) throw new Error("issue upsert returned no id");

      if (personNode !== null && edge !== null) {
        const { rows: personRows } = await client.query<{ id: string }>(
          `INSERT INTO nodes (source, external_id, type, label, properties)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (source, external_id)
           DO UPDATE SET label = EXCLUDED.label, properties = EXCLUDED.properties, updated_at = now()
           RETURNING id`,
          [personNode.source, personNode.externalId, personNode.type, personNode.label, JSON.stringify(personNode.properties)],
        );
        const personNodeId = personRows[0]?.id;
        if (personNodeId === undefined) throw new Error("person upsert returned no id");

        await client.query(
          `INSERT INTO edges (from_id, to_id, type)
           VALUES ($1, $2, $3)
           ON CONFLICT (from_id, to_id, type) DO NOTHING`,
          [issueNodeId, personNodeId, edge.type],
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
