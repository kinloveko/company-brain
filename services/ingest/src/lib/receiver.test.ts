import { describe, it, expect, vi } from "vitest";
import { createHmac } from "crypto";

vi.mock("../env.js", () => ({
  env: { GITHUB_WEBHOOK_SECRET: "gh-secret", JIRA_WEBHOOK_SECRET: "jira-secret" },
}));

import { GithubAdapter } from "../adapters/github.js";
import { JiraAdapter } from "../adapters/jira.js";
import {
  handleInbound,
  decodeApiGatewayBody,
  type ReceiverDeps,
} from "./receiver.js";

const GH_SECRET = "gh-secret";
const JIRA_SECRET = "jira-secret";
const deps: ReceiverDeps = {
  github: new GithubAdapter(GH_SECRET),
  jira: new JiraAdapter(JIRA_SECRET),
};

function ghSig(body: Buffer): string {
  return "sha256=" + createHmac("sha256", GH_SECRET).update(body).digest("hex");
}

const ghPayload = {
  action: "opened",
  issue: {
    id: 1,
    number: 42,
    title: "t",
    body: null,
    html_url: "https://github.com/o/r/issues/42",
    state: "open",
    assignee: null,
  },
  repository: { full_name: "o/r" },
};

const jiraPayload = {
  webhookEvent: "jira:issue_updated",
  issue: {
    id: "10001",
    key: "K-1",
    fields: {
      summary: "s",
      status: { name: "Done", statusCategory: { key: "done" } },
      assignee: null,
      reporter: null,
    },
  },
};

describe("handleInbound — github", () => {
  it("verified → 200 + tiny github message", () => {
    const raw = Buffer.from(JSON.stringify(ghPayload), "utf8");
    const r = handleInbound("github", raw, { "x-hub-signature-256": ghSig(raw) }, {}, deps);
    expect(r).toEqual({
      status: 200,
      message: { source: "github", repo: "o/r", number: 42, action: "opened" },
    });
  });

  it("bad signature → 401 (verify-first, never weakened)", () => {
    const raw = Buffer.from(JSON.stringify(ghPayload), "utf8");
    const r = handleInbound("github", raw, { "x-hub-signature-256": "sha256=bad" }, {}, deps);
    expect(r.status).toBe(401);
  });

  it("unhandled action → 200, no message", () => {
    const raw = Buffer.from(JSON.stringify({ ...ghPayload, action: "labeled" }), "utf8");
    const r = handleInbound("github", raw, { "x-hub-signature-256": ghSig(raw) }, {}, deps);
    expect(r).toEqual({ status: 200 });
  });

  it("HMAC verifies against bytes reconstructed from a base64 body (synthetic API Gateway fixture)", () => {
    const raw = Buffer.from(JSON.stringify(ghPayload), "utf8");
    const sig = ghSig(raw);
    const reconstructed = decodeApiGatewayBody(raw.toString("base64"), true);
    expect(reconstructed.equals(raw)).toBe(true);
    const r = handleInbound("github", reconstructed, { "x-hub-signature-256": sig }, {}, deps);
    expect(r.status).toBe(200);
  });
});

describe("handleInbound — jira", () => {
  it("valid token → 200 + tiny jira message", () => {
    const raw = Buffer.from(JSON.stringify(jiraPayload), "utf8");
    const r = handleInbound("jira", raw, {}, { token: JIRA_SECRET }, deps);
    expect(r).toEqual({ status: 200, message: { source: "jira", id: "10001" } });
  });

  it("bad token → 401", () => {
    const raw = Buffer.from(JSON.stringify(jiraPayload), "utf8");
    const r = handleInbound("jira", raw, {}, { token: "wrong" }, deps);
    expect(r.status).toBe(401);
  });
});

describe("handleInbound — unknown source", () => {
  it("→ 400", () => {
    expect(handleInbound("gcal", Buffer.alloc(0), {}, {}, deps).status).toBe(400);
  });
});
