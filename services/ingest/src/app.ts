import {
  serializerCompiler,
  validatorCompiler,
} from "@fastify/type-provider-zod";
import Fastify from "fastify";
import rawBody from "fastify-raw-body";
import { env } from "./env.js";
import { healthRoutes } from "./routes/health.js";
import { webhookRoutes } from "./routes/webhooks.js";
import type { Queue } from "./lib/queue.js";

export function buildApp(queue: Queue) {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
    },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // encoding: false → rawBody is a Buffer, so HMAC verifies the exact bytes.
  app.register(rawBody, { global: true, encoding: false, runFirst: true });

  app.register(healthRoutes);
  app.register(webhookRoutes(queue));

  return app;
}
