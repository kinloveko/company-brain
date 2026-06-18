import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createJiraIssue,
  loadJiraConfig,
  type JiraConfig,
} from "./jira-client.js";

const config: JiraConfig = {
  email: "bot@example.com",
  token: "test-token",
  baseUrl: "https://example.atlassian.net",
  projectKey: "KAN",
};

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("createJiraIssue", () => {
  it("returns key + url on a 201 success", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(201, {
        id: "10042",
        key: "KAN-42",
        self: "https://example.atlassian.net/rest/api/3/issue/10042",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createJiraIssue({ summary: "s", description: "d" }, config);

    expect(result).toEqual({
      ok: true,
      key: "KAN-42",
      url: "https://example.atlassian.net/browse/KAN-42",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns a typed error on a 4xx without throwing", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(400, { errorMessages: [], errors: { summary: "is required" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createJiraIssue({ summary: "", description: "d" }, config);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected failure");
    expect(result.status).toBe(400);
    expect(result.message).toContain("summary: is required");
    // 4xx is not retried.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a 5xx then returns a typed error after exhausting attempts", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(503, { errorMessages: ["Service Unavailable"] }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await createJiraIssue({ summary: "s", description: "d" }, config);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected failure");
    expect(result.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("omits assignee from the request body when not provided", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(201, {
        id: "1",
        key: "KAN-1",
        self: "https://example.atlassian.net/rest/api/3/issue/1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await createJiraIssue({ summary: "s", description: "d" }, config);

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const sent = JSON.parse(String(init.body)) as { fields: Record<string, unknown> };
    expect(sent.fields["assignee"]).toBeUndefined();
  });

  it("includes assignee.accountId when provided", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(201, {
        id: "1",
        key: "KAN-1",
        self: "https://example.atlassian.net/rest/api/3/issue/1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await createJiraIssue(
      { summary: "s", description: "d", assigneeAccountId: "acc-9" },
      config,
    );

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const sent = JSON.parse(String(init.body)) as {
      fields: { assignee?: { accountId: string } };
    };
    expect(sent.fields.assignee?.accountId).toBe("acc-9");
  });
});

describe("loadJiraConfig", () => {
  const ENV_KEYS = [
    "JIRA_API_EMAIL",
    "JIRA_API_TOKEN",
    "JIRA_BASE_URL",
    "JIRA_PROJECT_KEY",
  ] as const;
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    saved = {};
    for (const k of ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("fails fast when required env vars are missing", () => {
    expect(() => loadJiraConfig()).toThrow(/Invalid Jira write config/);
  });

  it("defaults projectKey to KAN when only credentials are set", () => {
    process.env["JIRA_API_EMAIL"] = "bot@example.com";
    process.env["JIRA_API_TOKEN"] = "test-token";
    process.env["JIRA_BASE_URL"] = "https://example.atlassian.net";

    expect(loadJiraConfig().projectKey).toBe("KAN");
  });
});
