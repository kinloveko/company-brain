import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyResultV2,
} from "aws-lambda";
import { loadSecretsIntoEnv } from "../lib/secrets.js";

// Lambda entry (SAM points here). Fetch SSM secrets into process.env FIRST,
// then dynamically import the env-dependent core — so env validation runs with
// secrets present and still fail-fasts. Local: loadSecretsIntoEnv is a no-op.
type Core = (e: APIGatewayProxyEventV2) => Promise<APIGatewayProxyResultV2>;
let core: Core | undefined;

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyResultV2> {
  if (core === undefined) {
    await loadSecretsIntoEnv();
    core = (await import("./webhook-core.js")).handler;
  }
  return core(event);
}
