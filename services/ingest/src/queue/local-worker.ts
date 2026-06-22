import "../load-env.js";
import pino from "pino";
import { SqsConsumer } from "../lib/queue.js";
import { IngestMessageSchema } from "../lib/messages.js";
import { processMessage } from "../lib/process-message.js";
import { buildProcessDeps } from "../lib/worker-deps.js";

// Local dev poller against LocalStack/real SQS. In deploy the worker is an
// SQS-event Lambda (src/handlers/worker.ts) — same processMessage core.
const log = pino({ level: process.env["LOG_LEVEL"] ?? "info" });
const consumer = SqsConsumer.fromEnv();
const deps = buildProcessDeps(log);

log.info({ msg: "local worker started (SQS poller)" });

while (true) {
  const messages = await consumer.receive();
  for (const m of messages) {
    try {
      const parsed = IngestMessageSchema.parse(JSON.parse(m.body));
      await processMessage(parsed, deps);
      await consumer.remove(m.receiptHandle);
      log.info({ msg: "processed + deleted" });
    } catch (err) {
      log.error({ msg: "process failed (left for redelivery/DLQ)", err });
    }
  }
}
