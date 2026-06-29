import { describe, it, expect, vi } from "vitest";
import { processMessage, type ProcessDeps } from "./process-message.js";

const noopLog = { info: () => {}, warn: () => {}, error: () => {} };

const jiraIssue = {
  id: "10001",
  key: "K-1",
  fields: {
    summary: "Redis pool exhausted",
    status: { name: "Done", statusCategory: { key: "done" } },
    assignee: { accountId: "a1", displayName: "Dev" },
    reporter: null,
  },
};

const ghOpenIssue = {
  id: 1,
  number: 42,
  title: "Login broken",
  body: null,
  html_url: "https://github.com/o/r/issues/42",
  state: "open",
  assignee: null,
};

const ghOpenPR = {
  id: 9001,
  number: 99,
  title: "Add feature X",
  body: "desc",
  html_url: "https://github.com/o/r/pull/99",
  state: "open",
  merged: null,
  user: { id: 200, login: "author", avatar_url: "https://avatars.githubusercontent.com/u/200" },
};

const ghReview = {
  id: 7890,
  user: { id: 300, login: "reviewer", avatar_url: "https://avatars.githubusercontent.com/u/300" },
  state: "approved",
};

function makeDeps(over: Partial<ProcessDeps> = {}): ProcessDeps {
  return {
    fetchJiraIssue: vi.fn().mockResolvedValue(jiraIssue),
    fetchGithubIssue: vi.fn().mockResolvedValue(ghOpenIssue),
    fetchGithubPR: vi.fn().mockResolvedValue(ghOpenPR),
    fetchGithubPRReview: vi.fn().mockResolvedValue(ghReview),
    persist: vi.fn().mockResolvedValue(["node-1"]),
    embed: vi.fn().mockResolvedValue(undefined),
    triage: vi.fn().mockResolvedValue(undefined),
    log: noopLog,
    ...over,
  };
}

describe("processMessage", () => {
  it("jira: re-fetches by id, persists, embeds — no triage", async () => {
    const deps = makeDeps();
    await processMessage({ source: "jira", id: "10001" }, deps);
    expect(deps.fetchJiraIssue).toHaveBeenCalledWith("10001");
    expect(deps.persist).toHaveBeenCalled();
    expect(deps.embed).toHaveBeenCalledWith(["node-1"]);
    expect(deps.triage).not.toHaveBeenCalled();
  });

  it("github issue opened: re-fetches by repo+number, persists, embeds, triages", async () => {
    const deps = makeDeps();
    await processMessage({ source: "github", eventType: "issue", repo: "o/r", number: 42, action: "opened" }, deps);
    expect(deps.fetchGithubIssue).toHaveBeenCalledWith("o/r", 42);
    expect(deps.persist).toHaveBeenCalled();
    expect(deps.embed).toHaveBeenCalledWith(["node-1"]);
    expect(deps.triage).toHaveBeenCalledTimes(1);
  });

  it("github issue closed: persists + embeds but does NOT triage", async () => {
    const deps = makeDeps({
      fetchGithubIssue: vi.fn().mockResolvedValue({
        ...ghOpenIssue,
        state: "closed",
      }),
    });
    await processMessage({ source: "github", eventType: "issue", repo: "o/r", number: 42, action: "closed" }, deps);
    expect(deps.persist).toHaveBeenCalled();
    expect(deps.triage).not.toHaveBeenCalled();
  });

  it("github pull_request: fetches PR, persists, embeds — no triage", async () => {
    const deps = makeDeps();
    await processMessage({ source: "github", eventType: "pull_request", repo: "o/r", number: 99, action: "opened" }, deps);
    expect(deps.fetchGithubPR).toHaveBeenCalledWith("o/r", 99);
    expect(deps.fetchGithubIssue).not.toHaveBeenCalled();
    expect(deps.persist).toHaveBeenCalled();
    expect(deps.embed).toHaveBeenCalledWith(["node-1"]);
    expect(deps.triage).not.toHaveBeenCalled();
  });

  it("github pull_request_review: fetches review + PR in parallel, persists, embeds", async () => {
    const deps = makeDeps();
    await processMessage({
      source: "github",
      eventType: "pull_request_review",
      repo: "o/r",
      prNumber: 99,
      reviewId: 7890,
    }, deps);
    expect(deps.fetchGithubPRReview).toHaveBeenCalledWith("o/r", 99, 7890);
    expect(deps.fetchGithubPR).toHaveBeenCalledWith("o/r", 99);
    expect(deps.fetchGithubIssue).not.toHaveBeenCalled();
    expect(deps.persist).toHaveBeenCalled();
    expect(deps.embed).toHaveBeenCalledWith(["node-1"]);
    expect(deps.triage).not.toHaveBeenCalled();
  });
});
