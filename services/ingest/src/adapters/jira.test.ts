import { describe, expect, it } from "vitest";
import { JiraAdapter } from "./jira.js";

const SECRET = "test-jira-secret";
const adapter = new JiraAdapter(SECRET);
const rawBody = Buffer.from("{}");
const headers = {};

const validPayload = {
  webhookEvent: "jira:issue_created",
  issue: {
    id: "10001",
    key: "PROJ-42",
    fields: {
      summary: "Fix the login bug",
      description: null,
      status: { name: "Open" },
      priority: null,
      assignee: null,
      reporter: null,
    },
  },
};

describe("JiraAdapter.verify", () => {
  it("returns true for a valid token", () => {
    expect(adapter.verify(rawBody, headers, { token: SECRET })).toBe(true);
  });

  it("returns false for a wrong token", () => {
    expect(adapter.verify(rawBody, headers, { token: "wrong" })).toBe(false);
  });

  it("returns false when token is missing", () => {
    expect(adapter.verify(rawBody, headers, {})).toBe(false);
  });

  it("returns false when query is undefined", () => {
    expect(adapter.verify(rawBody, headers)).toBe(false);
  });
});

describe("JiraAdapter.parse", () => {
  it("returns success for a valid payload", () => {
    expect(adapter.parse(validPayload).success).toBe(true);
  });

  it("returns failure when issue.fields is missing", () => {
    expect(adapter.parse({ webhookEvent: "jira:issue_created", issue: { id: "1", key: "P-1" } }).success).toBe(false);
  });

  it("returns success with null assignee and reporter", () => {
    expect(adapter.parse(validPayload).success).toBe(true);
  });
});

describe("JiraAdapter.toGraph", () => {
  it("returns issue node with type='issue'", () => {
    const parsed = adapter.parse(validPayload);
    if (!parsed.success) throw new Error("parse failed");
    const { nodes } = adapter.toGraph(parsed.data);
    expect(nodes[0]?.type).toBe("issue");
  });

  it("returns reporter edge when reporter is set", () => {
    const payload = {
      ...validPayload,
      issue: {
        ...validPayload.issue,
        fields: {
          ...validPayload.issue.fields,
          reporter: { accountId: "acc-2", displayName: "Bob", emailAddress: "bob@example.com" },
        },
      },
    };
    const parsed = adapter.parse(payload);
    if (!parsed.success) throw new Error("parse failed");
    const { edges } = adapter.toGraph(parsed.data);
    expect(edges[0]?.type).toBe("reported_by");
  });
});
