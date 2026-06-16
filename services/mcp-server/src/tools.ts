import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import type { BrainClient } from "./brain-client.js";
import { BrainError } from "./brain-client.js";

function ok(data: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function fail(error: unknown): CallToolResult {
  const message =
    error instanceof BrainError
      ? error.detail
        ? `${error.message}: ${error.detail}`
        : error.message
      : error instanceof Error
        ? error.message
        : String(error);
  return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
}

export function registerTools(server: McpServer, brain: BrainClient): void {
  server.registerTool(
    "search_brain",
    {
      title: "Search the knowledge graph",
      description:
        "Semantic search over the Company Brain knowledge graph (GitHub issues/PRs, " +
        "Jira tickets, calendar meetings, people). Returns the most relevant nodes " +
        "ranked by similarity, each with id, source, type, label, score and properties. " +
        "Use for open-ended discovery — 'find things related to X'. For a synthesized " +
        "answer instead of raw nodes, use ask_brain.",
      inputSchema: {
        query: z.string().min(1).describe("Natural-language search query"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("Max results to return (1-50, default 5)"),
      },
    },
    async ({ query, limit }) => {
      try {
        return ok(await brain.searchBrain(query, limit));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "ask_brain",
    {
      title: "Ask a grounded question",
      description:
        "Ask a natural-language question and get an answer synthesized only from the " +
        "knowledge graph, plus the source node ids it used. The answer is grounded — it " +
        "returns 'I don't know' rather than guessing when the graph lacks the facts. Use " +
        "when you want a direct answer; use search_brain when you want the raw matching nodes.",
      inputSchema: {
        question: z.string().min(1).describe("The question to answer from the graph"),
      },
    },
    async ({ question }) => {
      try {
        return ok(await brain.askBrain(question));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "get_entity_context",
    {
      title: "Get an entity and its neighborhood",
      description:
        "Look up a specific entity by name — a ticket title, GitHub issue title, meeting " +
        "name, or person's name — and return that node plus its directly connected nodes " +
        "and the relationships between them. Use when you already know the name of a thing " +
        "and want its immediate graph neighborhood. Returns found=false if no node matches.",
      inputSchema: {
        name: z
          .string()
          .min(1)
          .describe("Name/title of the entity (ticket, issue, meeting, or person)"),
      },
    },
    async ({ name }) => {
      try {
        return ok(await brain.getEntity(name));
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    "who_knows_about",
    {
      title: "Find people connected to a topic",
      description:
        "Given a topic, find the people most connected to matching items in the graph, " +
        "ranked by how many related nodes they are linked to (tickets they reported, " +
        "meetings they attended, etc.). Each result includes the person, a score, and the " +
        "'via' items that connect them. Use to answer 'who should I talk to about X' or " +
        "'who works on X'.",
      inputSchema: {
        topic: z.string().min(1).describe("The topic or area of expertise to search for"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("Max people to return (1-20, default 5)"),
      },
    },
    async ({ topic, limit }) => {
      try {
        return ok(await brain.whoKnows(topic, limit));
      } catch (error) {
        return fail(error);
      }
    },
  );
}
