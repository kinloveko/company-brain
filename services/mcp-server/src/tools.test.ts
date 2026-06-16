import { describe, expect, it, vi } from "vitest";

import { BrainClient, BrainError } from "./brain-client.js";
import { registerTools } from "./tools.js";

interface ToolResult {
  content: { type: string; text?: string }[];
  isError?: boolean;
}

type Handler = (args: Record<string, unknown>) => Promise<ToolResult>;

/** Minimal McpServer stand-in that captures registered tool handlers. */
function fakeServer(): {
  handlers: Map<string, Handler>;
  server: Parameters<typeof registerTools>[0];
} {
  const handlers = new Map<string, Handler>();
  const server = {
    registerTool(name: string, _config: unknown, cb: Handler) {
      handlers.set(name, cb);
    },
  } as unknown as Parameters<typeof registerTools>[0];
  return { handlers, server };
}

function clientWith(overrides: Partial<BrainClient>): BrainClient {
  return Object.assign(
    Object.create(BrainClient.prototype) as BrainClient,
    overrides,
  );
}

describe("registerTools", () => {
  it("registers all four tools", () => {
    const { handlers, server } = fakeServer();
    registerTools(server, clientWith({}));
    expect([...handlers.keys()].sort()).toEqual([
      "ask_brain",
      "get_entity_context",
      "search_brain",
      "who_knows_about",
    ]);
  });

  it("returns tool output as JSON text on success", async () => {
    const { handlers, server } = fakeServer();
    const brain = clientWith({
      searchBrain: vi.fn(async () => [
        {
          id: "n1",
          source: "jira",
          type: "issue",
          label: "KAN-7",
          score: 0.9,
          properties: {},
        },
      ]),
    });
    registerTools(server, brain);

    const result = await handlers.get("search_brain")?.({ query: "queue" });
    expect(result?.isError).toBeUndefined();
    expect(result?.content[0]?.text).toContain("KAN-7");
  });

  it("wraps BrainError as a structured tool error (never throws)", async () => {
    const { handlers, server } = fakeServer();
    const brain = clientWith({
      askBrain: vi.fn(async () => {
        throw new BrainError("Cannot reach brain-ai", "ECONNREFUSED");
      }),
    });
    registerTools(server, brain);

    const result = await handlers.get("ask_brain")?.({ question: "q" });
    expect(result?.isError).toBe(true);
    expect(result?.content[0]?.text).toBe(
      "Error: Cannot reach brain-ai: ECONNREFUSED",
    );
  });

  it("wraps unexpected errors too", async () => {
    const { handlers, server } = fakeServer();
    const brain = clientWith({
      whoKnows: vi.fn(async () => {
        throw new Error("kaboom");
      }),
    });
    registerTools(server, brain);

    const result = await handlers.get("who_knows_about")?.({ topic: "x" });
    expect(result?.isError).toBe(true);
    expect(result?.content[0]?.text).toBe("Error: kaboom");
  });
});
