import type { FastifyPluginAsync } from "fastify";
import { handleInbound } from "../lib/receiver.js";
import type { Queue } from "../lib/queue.js";

// Local Fastify webhook routes. Same receiver core as the API Gateway Lambda;
// the only difference is how raw bytes arrive (fastify-raw-body Buffer here,
// API Gateway base64 there).
export function webhookRoutes(queue: Queue): FastifyPluginAsync {
  return async (app) => {
    const register = (source: "github" | "jira"): void => {
      app.post(`/webhooks/${source}`, async (request, reply) => {
        const raw =
          (request as unknown as { rawBody?: Buffer }).rawBody ??
          Buffer.alloc(0);
        const result = handleInbound(
          source,
          raw,
          request.headers,
          request.query as Record<string, string | string[] | undefined>,
        );
        if (result.status === 200 && result.message) {
          await queue.enqueue(result.message);
          request.log.info({ msg: "enqueued", source });
        }
        const body =
          result.status === 200
            ? { ok: true }
            : { error: result.status === 401 ? "unauthorized" : "bad request" };
        return reply.status(result.status).send(body);
      });
    };
    register("github");
    register("jira");
  };
}
