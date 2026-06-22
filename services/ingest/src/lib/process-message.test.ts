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
  closed_by: null,
};

function makeDeps(over: Partial<ProcessDeps> = {}): ProcessDeps {
  return {
    fetchJiraIssue: vi.fn().mockResolvedValue(jiraIssue),
    fetchGithubIssue: vi.fn().mockResolvedValue(ghOpenIssue),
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

  it("github opened: re-fetches by repo+number, persists, embeds, triages", async () => {
    const deps = makeDeps();
    await processMessage({ source: "github", repo: "o/r", number: 42, action: "opened" }, deps);
    expect(deps.fetchGithubIssue).toHaveBeenCalledWith("o/r", 42);
    expect(deps.persist).toHaveBeenCalled();
    expect(deps.embed).toHaveBeenCalledWith(["node-1"]);
    expect(deps.triage).toHaveBeenCalledTimes(1);
  });

  it("github closed: persists + embeds but does NOT triage", async () => {
    const deps = makeDeps({
      fetchGithubIssue: vi.fn().mockResolvedValue({
        ...ghOpenIssue,
        state: "closed",
        closed_by: { id: 9, login: "closer", avatar_url: "https://avatars.githubusercontent.com/u/9" },
      }),
    });
    await processMessage({ source: "github", repo: "o/r", number: 42, action: "closed" }, deps);
    expect(deps.persist).toHaveBeenCalled();
    expect(deps.triage).not.toHaveBeenCalled();
  });
});
