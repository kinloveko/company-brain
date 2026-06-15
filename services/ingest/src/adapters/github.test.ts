import { createHmac } from "crypto";
import { describe, expect, it } from "vitest";
import { GithubAdapter } from "./github.js";

const SECRET = "test-secret";
const adapter = new GithubAdapter(SECRET);

const validPayload = {
  action: "opened",
  issue: {
    id: 1,
    number: 42,
    title: "Test issue",
    body: null,
    html_url: "https://github.com/owner/repo/issues/42",
    state: "open",
    assignee: null,
  },
};

function sign(body: string): string {
  return "sha256=" + createHmac("sha256", SECRET).update(body).digest("hex");
}

describe("GithubAdapter.verify", () => {
  it("returns true for a valid HMAC signature", () => {
    const body = JSON.stringify(validPayload);
    const sig = sign(body);
    expect(adapter.verify(Buffer.from(body), { "x-hub-signature-256": sig })).toBe(true);
  });

  it("returns false for an invalid signature", () => {
    const body = JSON.stringify(validPayload);
    expect(adapter.verify(Buffer.from(body), { "x-hub-signature-256": "sha256=bad" })).toBe(false);
  });

  it("returns false when signature header is missing", () => {
    const body = JSON.stringify(validPayload);
    expect(adapter.verify(Buffer.from(body), {})).toBe(false);
  });
});

describe("GithubAdapter.parse", () => {
  it("returns success for a valid payload", () => {
    const result = adapter.parse(validPayload);
    expect(result.success).toBe(true);
  });

  it("returns failure when required fields are missing", () => {
    const result = adapter.parse({ action: "opened" });
    expect(result.success).toBe(false);
  });
});

describe("GithubAdapter.toGraph", () => {
  it("returns issue node with type='issue'", () => {
    const parsed = adapter.parse(validPayload);
    if (!parsed.success) throw new Error("parse failed");
    const { nodes } = adapter.toGraph(parsed.data);
    expect(nodes[0]?.type).toBe("issue");
  });

  it("returns person node and edge when assignee present", () => {
    const payload = {
      ...validPayload,
      issue: {
        ...validPayload.issue,
        assignee: { id: 101, login: "octocat", avatar_url: "https://avatars.githubusercontent.com/u/101" },
      },
    };
    const parsed = adapter.parse(payload);
    if (!parsed.success) throw new Error("parse failed");
    const { nodes, edges } = adapter.toGraph(parsed.data);
    expect(nodes.find((n) => n.type === "person")?.label).toBe("octocat");
    expect(edges[0]?.type).toBe("assigned_to");
  });
});
