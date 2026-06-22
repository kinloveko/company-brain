import { mapIssueEvent } from "./github-mapper.js";
import { mapJiraIssueEvent } from "./jira-mapper.js";
import type { GraphEdge, GraphNode } from "./adapter.js";
import type { IngestMessage } from "./messages.js";
import type { IssueEvent, GithubRestIssue } from "../schemas/github.js";
import type { JiraIssue, JiraIssueEvent } from "../schemas/jira.js";

export interface ProcessLogger {
  info(obj: object): void;
  warn(obj: object): void;
  error(obj: object): void;
}

// Injected primitives — real impls wired by the worker handler, mocked in tests.
export interface ProcessDeps {
  fetchJiraIssue(id: string): Promise<JiraIssue>;
  fetchGithubIssue(repo: string, issueNumber: number): Promise<GithubRestIssue>;
  persist(nodes: GraphNode[], edges: GraphEdge[]): Promise<string[]>;
  embed(nodeIds: string[]): Promise<void>;
  triage(rawEvent: unknown): Promise<void>;
  log: ProcessLogger;
}

// Re-fetch fresh state from the tiny locator, map to the graph, persist, embed,
// and (newly opened GitHub issues only) auto-triage. The webhook only told us
// *what* changed; the field values come from the source of truth right now.
export async function processMessage(
  msg: IngestMessage,
  deps: ProcessDeps,
): Promise<void> {
  if (msg.source === "jira") {
    const issue = await deps.fetchJiraIssue(msg.id);
    // Re-fetched state is treated as an update; resolved_by keys off the
    // current assignee + done-category status, not the original event actor.
    const event: JiraIssueEvent = {
      webhookEvent: "jira:issue_updated",
      user: null,
      issue,
    };
    const { nodes, edges } = mapJiraIssueEvent(event);
    const ids = await deps.persist(nodes, edges);
    await deps.embed(ids);
    deps.log.info({ msg: "processed", source: "jira", id: msg.id });
    return;
  }

  // github
  const ghIssue = await deps.fetchGithubIssue(msg.repo, msg.number);
  const event: IssueEvent = {
    action: msg.action,
    issue: {
      id: ghIssue.id,
      number: ghIssue.number,
      title: ghIssue.title,
      body: ghIssue.body,
      html_url: ghIssue.html_url,
      state: ghIssue.state,
      assignee: ghIssue.assignee,
    },
    repository: { full_name: msg.repo },
    // The closer (resolver on a close) comes from the re-fetched issue.
    sender: ghIssue.closed_by ?? null,
  };
  const { nodes, edges } = mapIssueEvent(event);
  const ids = await deps.persist(nodes, edges);
  await deps.embed(ids);
  if (msg.action === "opened") {
    await deps.triage(event);
  }
  deps.log.info({
    msg: "processed",
    source: "github",
    repo: msg.repo,
    number: msg.number,
    action: msg.action,
  });
}
