import { describe, expect, it, vi } from "vitest";

vi.mock("../env.js", () => ({
  env: {
    PORT: 3000,
    LOG_LEVEL: "info",
    DATABASE_URL: "postgres://localhost/test",
    REDIS_URL: "redis://localhost:6379",
    GITHUB_WEBHOOK_SECRET: "test-gh-secret",
    JIRA_WEBHOOK_SECRET: "test-jira-secret",
  },
}));

const { routeToAdapter } = await import("./route-adapter.js");

const githubPayload = {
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

const jiraPayload = {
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

const gcalPayload = {
  id: "evt-1",
  summary: "Team sync",
  status: "confirmed",
  start: { dateTime: "2026-06-15T10:00:00Z" },
  end: { dateTime: "2026-06-15T10:30:00Z" },
};

describe("routeToAdapter", () => {
  it("routes github source to issue GraphPayload", () => {
    const result = routeToAdapter("github", githubPayload);
    expect(result).not.toBeNull();
    expect(result?.nodes[0]?.type).toBe("issue");
    expect(result?.nodes[0]?.source).toBe("github");
  });

  it("routes jira source to issue GraphPayload", () => {
    const result = routeToAdapter("jira", jiraPayload);
    expect(result).not.toBeNull();
    expect(result?.nodes[0]?.type).toBe("issue");
    expect(result?.nodes[0]?.source).toBe("jira");
  });

  it("routes gcal source to meeting GraphPayload", () => {
    const result = routeToAdapter("gcal", gcalPayload);
    expect(result).not.toBeNull();
    expect(result?.nodes[0]?.type).toBe("meeting");
    expect(result?.nodes[0]?.source).toBe("gcal");
  });

  it("returns null for unknown source", () => {
    expect(routeToAdapter("unknown", githubPayload)).toBeNull();
  });

  it("returns null for invalid github payload", () => {
    expect(routeToAdapter("github", { action: "opened" })).toBeNull();
  });

  it("returns null for invalid jira payload", () => {
    expect(routeToAdapter("jira", { webhookEvent: "jira:issue_created" })).toBeNull();
  });
});
