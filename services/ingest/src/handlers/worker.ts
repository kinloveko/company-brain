import type { SQSEvent, SQSBatchResponse } from "aws-lambda";
import { loadSecretsIntoEnv } from "../lib/secrets.js";

// Lambda entry (SAM points here). Fetch SSM secrets into process.env FIRST,
// then dynamically import the env-dependent core — so env validation runs with
// secrets present and still fail-fasts. Local: loadSecretsIntoEnv is a no-op.
type Core = (e: SQSEvent) => Promise<SQSBatchResponse>;
let core: Core | undefined;

export async function handler(event: SQSEvent): Promise<SQSBatchResponse> {
  if (core === undefined) {
    await loadSecretsIntoEnv();
    core = (await import("./worker-core.js")).handler;
  }
  return core(event);
}
