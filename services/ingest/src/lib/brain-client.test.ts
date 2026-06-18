import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrainClient } from "./brain-client.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe("brainClient.embedNodes", () => {
  it("posts node ids and returns the embedded count", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { embedded: 2 }));
    vi.stubGlobal("fetch", fetchMock);

    const client = createBrainClient("http://brain:8000");
    const count = await client.embedNodes(["a", "b"]);

    expect(count).toBe(2);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://brain:8000/embed-node");
    expect(JSON.parse(String(init.body))).toEqual({ node_ids: ["a", "b"] });
  });

  it("returns 0 without calling fetch when there are no ids", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const client = createBrainClient("http://brain:8000");
    expect(await client.embedNodes([])).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws on an HTTP error", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(503, { detail: "busy" }));
    vi.stubGlobal("fetch", fetchMock);

    const client = createBrainClient("http://brain:8000");
    await expect(client.embedNodes(["a"])).rejects.toThrow(/HTTP 503/);
  });
});
