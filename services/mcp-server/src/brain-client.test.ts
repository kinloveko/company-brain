import { afterEach, describe, expect, it, vi } from "vitest";

import { BrainClient, BrainError } from "./brain-client.js";

function mockFetch(impl: typeof fetch): void {
  vi.stubGlobal("fetch", vi.fn(impl));
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BrainClient.searchBrain", () => {
  it("parses a valid search response and sends top_k", async () => {
    let captured: { url: string; body: unknown } | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string | URL | Request, init?: RequestInit) => {
        captured = {
          url: String(url),
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        };
        return Promise.resolve(
          jsonResponse([
            {
              id: "n1",
              source: "jira",
              type: "issue",
              label: "KAN-7",
              score: 0.9,
              properties: { key: "KAN-7" },
            },
          ]),
        );
      }),
    );

    const result = await new BrainClient("http://brain").searchBrain("queue", 3);

    expect(result).toHaveLength(1);
    expect(result[0]?.label).toBe("KAN-7");
    expect(captured?.url).toBe("http://brain/search");
    expect(captured?.body).toEqual({ query: "queue", top_k: 3 });
  });

  it("defaults top_k to 5 when limit omitted", async () => {
    let body: unknown;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string | URL | Request, init?: RequestInit) => {
        body = init?.body ? JSON.parse(String(init.body)) : undefined;
        return Promise.resolve(jsonResponse([]));
      }),
    );

    await new BrainClient("http://brain").searchBrain("x");

    expect((body as { top_k: number }).top_k).toBe(5);
  });
});

describe("BrainClient error handling", () => {
  it("throws BrainError when brain-ai is unreachable", async () => {
    mockFetch(async () => {
      throw new Error("ECONNREFUSED");
    });
    const client = new BrainClient("http://brain");
    await expect(client.askBrain("q")).rejects.toBeInstanceOf(BrainError);
  });

  it("throws BrainError on non-2xx status", async () => {
    mockFetch(async () => jsonResponse({ detail: "boom" }, 500));
    const client = new BrainClient("http://brain");
    await expect(client.searchBrain("q")).rejects.toMatchObject({
      name: "BrainError",
      message: expect.stringContaining("HTTP 500"),
    });
  });

  it("throws BrainError when the response shape is unexpected", async () => {
    // missing required fields → zod validation fails
    mockFetch(async () => jsonResponse({ answer: 123 }));
    const client = new BrainClient("http://brain");
    await expect(client.askBrain("q")).rejects.toMatchObject({
      message: expect.stringContaining("unexpected response shape"),
    });
  });

  it("throws BrainError on invalid JSON", async () => {
    mockFetch(
      async () =>
        new Response("not json", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    const client = new BrainClient("http://brain");
    await expect(client.askBrain("q")).rejects.toMatchObject({
      message: expect.stringContaining("invalid JSON"),
    });
  });
});

describe("BrainClient.getEntity / whoKnows", () => {
  it("parses an entity-not-found response", async () => {
    mockFetch(async () =>
      jsonResponse({
        found: false,
        node: null,
        neighbors: [],
        relationships: [],
      }),
    );
    const result = await new BrainClient("http://brain").getEntity("missing");
    expect(result.found).toBe(false);
    expect(result.node).toBeNull();
  });

  it("parses a who-knows ranking", async () => {
    mockFetch(async () =>
      jsonResponse([
        { person: { id: "p1", label: "Kenneth Dela Cruz" }, score: 2, via: ["A", "B"] },
      ]),
    );
    const result = await new BrainClient("http://brain").whoKnows("queue");
    expect(result[0]?.person.label).toBe("Kenneth Dela Cruz");
    expect(result[0]?.score).toBe(2);
  });
});
