import { z } from "zod";
import { JiraIssueSchema, type JiraIssue } from "../schemas/jira.js";

// ── config (scoped env validation) ────────────────────────────────────────────
// Validated here rather than in the global env.ts so the webhook server and
// worker — which never write to Jira — don't crash when these are absent.

const JiraConfigSchema = z.object({
  email: z.string().min(1),
  token: z.string().min(1),
  baseUrl: z.string().url().transform((u) => u.replace(/\/+$/, "")),
  projectKey: z.string().min(1),
});

export type JiraConfig = z.infer<typeof JiraConfigSchema>;

export function loadJiraConfig(): JiraConfig {
  const result = JiraConfigSchema.safeParse({
    email: process.env["JIRA_API_EMAIL"],
    token: process.env["JIRA_API_TOKEN"],
    baseUrl: process.env["JIRA_BASE_URL"],
    projectKey: process.env["JIRA_PROJECT_KEY"] ?? "KAN",
  });
  if (!result.success) {
    // Missing/invalid write credentials is a configuration error — fail fast
    // rather than attempting a doomed API call. Field names only, no values.
    const fields = Object.keys(result.error.flatten().fieldErrors).join(", ");
    throw new Error(`Invalid Jira write config — check env vars: ${fields}`);
  }
  return result.data;
}

// ── re-fetch (worker reads fresh state from the tiny SQS locator) ─────────────

export async function fetchJiraIssue(
  idOrKey: string,
  config: JiraConfig = loadJiraConfig(),
): Promise<JiraIssue> {
  const auth = Buffer.from(`${config.email}:${config.token}`).toString("base64");
  const res = await fetch(`${config.baseUrl}/rest/api/3/issue/${idOrKey}`, {
    headers: { authorization: `Basic ${auth}`, accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Jira issue fetch failed (HTTP ${res.status})`);
  }
  const parsed = JiraIssueSchema.safeParse(await res.json());
  if (!parsed.success) {
    throw new Error("Jira issue response failed validation");
  }
  return parsed.data;
}

// ── request / response types ──────────────────────────────────────────────────

export interface CreateJiraIssueInput {
  summary: string;
  description: string;
  assigneeAccountId?: string;
}

export type CreateJiraIssueResult =
  | { ok: true; key: string; url: string }
  | { ok: false; status?: number; message: string };

// Jira REST v3 returns this on a successful create. Validated as an untrusted
// boundary — the LLM/network is not to be trusted to keep its shape.
const CreateIssueResponseSchema = z.object({
  id: z.string(),
  key: z.string().min(1),
  self: z.string().url(),
});

// Jira's error envelope. Both fields are optional and either may be present.
const JiraErrorSchema = z.object({
  errorMessages: z.array(z.string()).optional(),
  errors: z.record(z.string(), z.string()).optional(),
});

const ISSUE_TYPE = "Task";
const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 300;

// ── ADF: Jira v3 descriptions are Atlassian Document Format, not plain text ────

function toADF(text: string): unknown {
  return {
    type: "doc",
    version: 1,
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text }],
      },
    ],
  };
}

// ── helpers ───────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffDelay(attempt: number): number {
  return BASE_DELAY_MS * 2 ** attempt + Math.floor(Math.random() * 100);
}

async function parseJiraError(res: Response): Promise<string> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return `Jira returned HTTP ${res.status} with a non-JSON body.`;
  }
  const parsed = JiraErrorSchema.safeParse(body);
  if (!parsed.success) {
    return `Jira returned HTTP ${res.status}.`;
  }
  const messages = [
    ...(parsed.data.errorMessages ?? []),
    ...Object.entries(parsed.data.errors ?? {}).map(([k, v]) => `${k}: ${v}`),
  ];
  return messages.length > 0
    ? `Jira HTTP ${res.status}: ${messages.join("; ")}`
    : `Jira returned HTTP ${res.status}.`;
}

// ── main ──────────────────────────────────────────────────────────────────────

export async function createJiraIssue(
  input: CreateJiraIssueInput,
  config: JiraConfig = loadJiraConfig(),
): Promise<CreateJiraIssueResult> {
  const url = `${config.baseUrl}/rest/api/3/issue`;
  const auth = Buffer.from(`${config.email}:${config.token}`).toString("base64");

  const fields: Record<string, unknown> = {
    project: { key: config.projectKey },
    issuetype: { name: ISSUE_TYPE },
    summary: input.summary,
    description: toADF(input.description),
  };
  if (input.assigneeAccountId !== undefined) {
    fields["assignee"] = { accountId: input.assigneeAccountId };
  }

  const requestInit: RequestInit = {
    method: "POST",
    headers: {
      authorization: `Basic ${auth}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({ fields }),
  };

  let lastMessage = "Jira request failed.";
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, requestInit);
    } catch (err) {
      // Network/transport failure — transient, retry.
      lastMessage = `Cannot reach Jira: ${err instanceof Error ? err.message : String(err)}`;
      if (attempt < MAX_ATTEMPTS - 1) {
        await sleep(backoffDelay(attempt));
        continue;
      }
      return { ok: false, message: lastMessage };
    }

    if (res.ok) {
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        return { ok: false, status: res.status, message: "Jira success response was not JSON." };
      }
      const parsed = CreateIssueResponseSchema.safeParse(body);
      if (!parsed.success) {
        return {
          ok: false,
          status: res.status,
          message: "Jira success response failed validation (unexpected shape).",
        };
      }
      return {
        ok: true,
        key: parsed.data.key,
        url: `${config.baseUrl}/browse/${parsed.data.key}`,
      };
    }

    // 5xx — transient server error, retry with backoff.
    if (res.status >= 500) {
      lastMessage = await parseJiraError(res);
      if (attempt < MAX_ATTEMPTS - 1) {
        await sleep(backoffDelay(attempt));
        continue;
      }
      return { ok: false, status: res.status, message: lastMessage };
    }

    // 4xx — client error, not retryable.
    return { ok: false, status: res.status, message: await parseJiraError(res) };
  }

  return { ok: false, message: lastMessage };
}
