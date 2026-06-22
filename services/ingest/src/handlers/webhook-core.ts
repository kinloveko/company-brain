import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyResultV2,
} from "aws-lambda";
import { handleInbound, decodeApiGatewayBody } from "../lib/receiver.js";
import { SqsQueue } from "../lib/queue.js";

// API Gateway (HTTP API) → webhook receiver core. Verifies, extracts the tiny
// locator, enqueues to SQS. The raw bytes are reconstructed from API Gateway's
// (possibly base64) body BEFORE verification — HMAC is verified against the
// exact bytes, never weakened. Loaded by the bootstrap AFTER secrets are in env.
const queue = SqsQueue.fromEnv();

function sourceFromPath(path: string | undefined): string {
  if (path?.endsWith("/webhooks/github")) return "github";
  if (path?.endsWith("/webhooks/jira")) return "jira";
  return "";
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyResultV2> {
  const source = sourceFromPath(event.rawPath);
  const raw = decodeApiGatewayBody(event.body, event.isBase64Encoded ?? false);

  const result = handleInbound(
    source,
    raw,
    event.headers ?? {},
    event.queryStringParameters ?? {},
  );

  if (result.status === 200 && result.message) {
    await queue.enqueue(result.message);
  }

  const body =
    result.status === 200
      ? { ok: true }
      : { error: result.status === 401 ? "unauthorized" : "bad request" };
  return { statusCode: result.status, body: JSON.stringify(body) };
}
