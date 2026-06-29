import { GithubAdapter } from "../adapters/github.js";
import { JiraAdapter } from "../adapters/jira.js";
import { PullRequestEventSchema, PullRequestReviewEventSchema } from "../schemas/github.js";
import { env } from "../env.js";
import type { IngestMessage } from "./messages.js";

const HANDLED_GITHUB_ACTIONS = new Set([
  "opened",
  "edited",
  "closed",
  "reopened",
  "assigned",
  "unassigned",
]);

const HANDLED_PR_ACTIONS = new Set([
  "opened",
  "closed",
  "reopened",
]);

const HANDLED_JIRA_EVENTS = new Set([
  "jira:issue_created",
  "jira:issue_updated",
]);

export interface ReceiverDeps {
  github: GithubAdapter;
  jira: JiraAdapter;
}

export function receiverFromEnv(): ReceiverDeps {
  return {
    github: new GithubAdapter(env.GITHUB_WEBHOOK_SECRET),
    jira: new JiraAdapter(env.JIRA_WEBHOOK_SECRET),
  };
}

// 200 with a message → enqueue it. 200 without → verified but not a handled
// event (ack, no work). 400 → bad payload. 401 → failed verification.
export type InboundResult =
  | { status: 200; message?: IngestMessage }
  | { status: 400 }
  | { status: 401 };

type Headers = Readonly<Record<string, string | string[] | undefined>>;
type Query = Readonly<Record<string, string | string[] | undefined>>;

function parseJson(rawBody: Buffer): unknown {
  return JSON.parse(rawBody.toString("utf8"));
}

// Reconstruct the EXACT raw bytes from an API Gateway body. When the gateway
// flags isBase64Encoded, decode base64 — never treat it as text and re-encode,
// which would corrupt the bytes the HMAC was computed over.
export function decodeApiGatewayBody(
  body: string | undefined,
  isBase64Encoded: boolean,
): Buffer {
  if (body === undefined) return Buffer.alloc(0);
  return isBase64Encoded
    ? Buffer.from(body, "base64")
    : Buffer.from(body, "utf8");
}

// Verify FIRST against the exact raw bytes, then extract the tiny locator. The
// caller is responsible for handing us byte-exact rawBody (e.g. decoding API
// Gateway's base64). Verification is never weakened or skipped.
export function handleInbound(
  source: string,
  rawBody: Buffer,
  headers: Headers,
  query: Query,
  deps: ReceiverDeps = receiverFromEnv(),
): InboundResult {
  if (source === "github") {
    if (!deps.github.verify(rawBody, headers)) return { status: 401 };

    const payload = parseJson(rawBody);
    const githubEvent =
      typeof headers["x-github-event"] === "string"
        ? headers["x-github-event"]
        : undefined;

    if (githubEvent === "pull_request_review") {
      const result = PullRequestReviewEventSchema.safeParse(payload);
      if (!result.success) return { status: 400 };
      if (result.data.action !== "submitted") return { status: 200 };
      const { review, pull_request: pr, repository } = result.data;
      return {
        status: 200,
        message: {
          source: "github",
          eventType: "pull_request_review",
          repo: repository.full_name,
          prNumber: pr.number,
          reviewId: review.id,
        },
      };
    }

    if (githubEvent === "pull_request") {
      const result = PullRequestEventSchema.safeParse(payload);
      if (!result.success) return { status: 400 };
      const { action, pull_request: pr, repository } = result.data;
      if (!HANDLED_PR_ACTIONS.has(action)) return { status: 200 };
      return {
        status: 200,
        message: {
          source: "github",
          eventType: "pull_request",
          repo: repository.full_name,
          number: pr.number,
          action,
        },
      };
    }

    // Default: issues event (x-github-event: issues or header absent).
    const issueResult = deps.github.parse(payload);
    if (!issueResult.success) return { status: 400 };
    const { action, issue, repository } = issueResult.data;
    if (!HANDLED_GITHUB_ACTIONS.has(action)) return { status: 200 };
    if (!repository) return { status: 400 };
    return {
      status: 200,
      message: {
        source: "github",
        eventType: "issue",
        repo: repository.full_name,
        number: issue.number,
        action,
      },
    };
  }

  if (source === "jira") {
    if (!deps.jira.verify(rawBody, headers, query)) return { status: 401 };
    const parsed = deps.jira.parse(parseJson(rawBody));
    if (!parsed.success) return { status: 400 };
    const { webhookEvent, issue } = parsed.data;
    if (!HANDLED_JIRA_EVENTS.has(webhookEvent)) return { status: 200 };
    return { status: 200, message: { source: "jira", id: issue.id } };
  }

  return { status: 400 };
}
