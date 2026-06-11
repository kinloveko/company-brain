import {
  serializerCompiler,
  validatorCompiler,
} from "@fastify/type-provider-zod";
import Fastify from "fastify";
import rawBody from "fastify-raw-body";
import { env } from "./env.js";
import { healthRoutes } from "./routes/health.js";
import { githubWebhookRoutes } from "./routes/webhooks/github.js";

export function buildApp() {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
    },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.register(rawBody, { global: false, encoding: "utf8", runFirst: true });

  app.register(healthRoutes);
  app.register(githubWebhookRoutes);

  return app;
}
