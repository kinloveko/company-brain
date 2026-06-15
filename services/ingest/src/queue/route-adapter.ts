import { GithubAdapter } from "../adapters/github.js";
import { JiraAdapter } from "../adapters/jira.js";
import { gcalAdapter } from "../adapters/gcal.js";
import type { GraphPayload, SourceAdapter } from "../lib/adapter.js";
import { env } from "../env.js";

const githubAdapter = new GithubAdapter(env.GITHUB_WEBHOOK_SECRET);
const jiraAdapter = new JiraAdapter(env.JIRA_WEBHOOK_SECRET);

function processRaw<T>(adapter: SourceAdapter<T>, raw: unknown): GraphPayload | null {
  const result = adapter.parse(raw);
  if (!result.success) return null;
  return adapter.toGraph(result.data);
}

export function routeToAdapter(source: string, raw: unknown): GraphPayload | null {
  if (source === "github") return processRaw(githubAdapter, raw);
  if (source === "jira") return processRaw(jiraAdapter, raw);
  if (source === "gcal") return processRaw(gcalAdapter, raw);
  return null;
}
