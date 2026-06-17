import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "./api.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("api.getStats", () => {
  it("requests /stats with the stale_days param and parses the body", async () => {
    let url = "";
    vi.stubGlobal(
      "fetch",
      vi.fn((u: string | URL | Request) => {
        url = String(u);
        return Promise.resolve(
          jsonResponse({ by_type: [], by_source: [], stale_items: [] }),
        );
      }),
    );

    const stats = await api.getStats(30);
    expect(url).toContain("/stats?stale_days=30");
    expect(stats.by_type).toEqual([]);
  });
});

describe("api.ask", () => {
  it("POSTs the question and returns answer + sources", async () => {
    let body: unknown;
    vi.stubGlobal(
      "fetch",
      vi.fn((_u: string | URL | Request, init?: RequestInit) => {
        body = init?.body ? JSON.parse(String(init.body)) : undefined;
        return Promise.resolve(
          jsonResponse({
            answer: "Kenneth reported it.",
            sources: [{ id: "n1", label: "KAN-7" }],
          }),
        );
      }),
    );

    const result = await api.ask("Who reported KAN-7?");
    expect(body).toEqual({ question: "Who reported KAN-7?" });
    expect(result.answer).toContain("Kenneth");
    expect(result.sources[0]?.label).toBe("KAN-7");
  });
});

describe("api error handling", () => {
  it("throws a friendly error when brain-ai is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("ECONNREFUSED"))),
    );
    await expect(api.getRecent()).rejects.toThrow(/Cannot reach brain-ai/);
  });

  it("throws on non-2xx status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({}, 500))),
    );
    await expect(api.getStats()).rejects.toThrow(/HTTP 500/);
  });
});
