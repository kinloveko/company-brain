import "dotenv/config";
import pino from "pino";
import { gcalAdapter } from "../adapters/gcal.js";
import { db } from "../db.js";
import {
  authorize,
  fetchUpdatedEvents,
  getCalendarClient,
  isTokenSaved,
  loadSyncCursor,
  saveSyncCursor,
} from "../lib/gcal-client.js";

const POLL_INTERVAL_MS = 5 * 60 * 1000;
const log = pino({ level: process.env["LOG_LEVEL"] ?? "info" }).child({ source: "gcal" });

async function upsertGraph(nodes: ReturnType<typeof gcalAdapter.toGraph>["nodes"], edges: ReturnType<typeof gcalAdapter.toGraph>["edges"]) {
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
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function poll(): Promise<void> {
  log.info({ msg: "polling" });

  const calendarClient = await getCalendarClient();
  const syncCursor = loadSyncCursor();

  let events: unknown[];
  let nextSyncCursor: string;

  try {
    ({ events, nextSyncCursor } = await fetchUpdatedEvents(calendarClient, syncCursor));
  } catch (err) {
    log.error({ msg: "fetch failed", err });
    return;
  }

  log.info({ msg: `fetched ${events.length} events` });

  for (const raw of events) {
    const parsed = gcalAdapter.parse(raw);
    if (!parsed.success) {
      log.warn({ msg: "skipping invalid event", errors: parsed.errors });
      continue;
    }

    const { nodes, edges } = gcalAdapter.toGraph(parsed.data);
    try {
      await upsertGraph(nodes, edges);
      log.info({ msg: "stored", externalId: parsed.data.id });
    } catch (err) {
      log.error({ msg: "upsert failed", externalId: parsed.data.id, err });
    }
  }

  saveSyncCursor(nextSyncCursor);
}

if (!isTokenSaved()) {
  await authorize();
}

await poll();
setInterval(() => { void poll(); }, POLL_INTERVAL_MS);
