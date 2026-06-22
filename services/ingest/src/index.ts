import "./load-env.js";
import { buildApp } from "./app.js";
import { env } from "./env.js";
import { SqsQueue } from "./lib/queue.js";

const app = buildApp(SqsQueue.fromEnv());

try {
  await app.listen({ port: env.PORT, host: "0.0.0.0" });
  app.log.info({ source: "ingest", port: env.PORT, msg: "Server started" });
} catch (err) {
  app.log.error({ source: "ingest", err, msg: "Failed to start server" });
  process.exit(1);
}
