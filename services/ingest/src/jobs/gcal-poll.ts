import "../load-env.js";
import pino from "pino";
import { gcalAdapter } from "../adapters/gcal.js";
import { ingestQueue } from "../queue/ingest-queue.js";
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

    const job = await ingestQueue.add("gcal-event", {
      source: "gcal",
      externalId: parsed.data.id,
      raw,
    });

    log.info({ msg: "enqueued", externalId: parsed.data.id, jobId: job.id });
  }

  saveSyncCursor(nextSyncCursor);
}

if (!isTokenSaved()) {
  await authorize();
}

await poll();
setInterval(() => {
  void poll();
}, POLL_INTERVAL_MS);
