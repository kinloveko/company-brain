import type { SQSEvent, SQSBatchResponse } from "aws-lambda";
import { IngestMessageSchema } from "../lib/messages.js";
import { processMessage } from "../lib/process-message.js";
import { buildProcessDeps } from "../lib/worker-deps.js";

// SQS event source → worker core. One record per message. Failures are
// reported per-message (ReportBatchItemFailures) so a single poison message
// does not replay the whole batch; SQS redelivers it until maxReceiveCount,
// then the DLQ catches it. Loaded by the bootstrap AFTER secrets are in env.
const log = {
  info: (o: object) => console.log(JSON.stringify(o)),
  warn: (o: object) => console.warn(JSON.stringify(o)),
  error: (o: object) => console.error(JSON.stringify(o)),
};
const deps = buildProcessDeps(log);

export async function handler(event: SQSEvent): Promise<SQSBatchResponse> {
  const batchItemFailures: { itemIdentifier: string }[] = [];
  for (const record of event.Records) {
    try {
      const msg = IngestMessageSchema.parse(JSON.parse(record.body));
      await processMessage(msg, deps);
    } catch (err) {
      log.error({
        msg: "worker.record_failed",
        messageId: record.messageId,
        err: err instanceof Error ? err.message : String(err),
      });
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
}
