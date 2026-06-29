import { mapIssueEvent, mapPullRequestEvent, mapPullRequestReviewEvent } from "./github-mapper.js";
import { mapJiraIssueEvent } from "./jira-mapper.js";
import type { GraphEdge, GraphNode } from "./adapter.js";
import type { IngestMessage } from "./messages.js";
import type {
  IssueEvent,
  GithubRestIssue,
  GithubRestPullRequest,
  GithubRestPullRequestReview,
} from "../schemas/github.js";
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
  fetchGithubPR(repo: string, prNumber: number): Promise<GithubRestPullRequest>;
  fetchGithubPRReview(repo: string, prNumber: number, reviewId: number): Promise<GithubRestPullRequestReview>;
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

  // github — branch on eventType
  if (msg.eventType === "pull_request_review") {
    // Fetch review + PR in parallel; both are needed to build the edge.
    const [review, pr] = await Promise.all([
      deps.fetchGithubPRReview(msg.repo, msg.prNumber, msg.reviewId),
      deps.fetchGithubPR(msg.repo, msg.prNumber),
    ]);
    const { nodes, edges } = mapPullRequestReviewEvent(review, pr);
    const ids = await deps.persist(nodes, edges);
    await deps.embed(ids);
    deps.log.info({
      msg: "processed",
      source: "github",
      eventType: "pull_request_review",
      repo: msg.repo,
      prNumber: msg.prNumber,
      reviewId: msg.reviewId,
    });
    return;
  }

  if (msg.eventType === "pull_request") {
    const pr = await deps.fetchGithubPR(msg.repo, msg.number);
    const { nodes, edges } = mapPullRequestEvent(pr);
    const ids = await deps.persist(nodes, edges);
    await deps.embed(ids);
    deps.log.info({
      msg: "processed",
      source: "github",
      eventType: "pull_request",
      repo: msg.repo,
      number: msg.number,
      action: msg.action,
    });
    return;
  }

  // issue (msg.eventType === "issue")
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
