#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { BrainClient } from "./brain-client.js";
import { env } from "./env.js";
import { registerTools } from "./tools.js";

async function main(): Promise<void> {
  const server = new McpServer({ name: "company-brain", version: "0.1.0" });
  const brain = new BrainClient(env.BRAIN_AI_URL);
  registerTools(server, brain);

  // stdio: stdout is the MCP protocol channel — never write logs there.
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(
    `company-brain MCP server ready (brain-ai: ${env.BRAIN_AI_URL})\n`,
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Fatal: ${message}\n`);
  process.exit(1);
});
