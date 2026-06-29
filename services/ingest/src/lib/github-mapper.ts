import type { GraphEdge, GraphNode, GraphPayload } from "./adapter.js";
import type {
  GithubUser,
  IssueEvent,
  GithubRestPullRequest,
  GithubRestPullRequestReview,
} from "../schemas/github.js";

function personNode(user: GithubUser): GraphNode {
  return {
    source: "github",
    externalId: String(user.id),
    type: "person",
    label: user.login,
    properties: {
      login: user.login,
      avatar_url: user.avatar_url,
    },
  };
}

// A close resolves the work when it's a plain issue (no `merged` field) or a
// merged PR. A PR closed without merging was abandoned, not resolved.
function isResolved(event: IssueEvent): boolean {
  if (event.action !== "closed") return false;
  const isPr = event.issue.merged !== undefined;
  return isPr ? event.issue.merged === true : true;
}

export function mapIssueEvent(event: IssueEvent): GraphPayload {
  const { issue } = event;

  const issueNode: GraphNode = {
    source: "github",
    externalId: String(issue.id),
    type: "issue",
    label: issue.title,
    properties: {
      number: issue.number,
      html_url: issue.html_url,
      state: issue.state,
      body: issue.body,
    },
  };

  const nodes: GraphNode[] = [issueNode];
  const edges: GraphEdge[] = [];

  if (issue.assignee !== null) {
    nodes.push(personNode(issue.assignee));
    edges.push({
      fromExternalId: issueNode.externalId,
      toExternalId: String(issue.assignee.id),
      type: "assigned_to",
    });
  }

  // resolved_by credits the ASSIGNEE — who owned the work — consistent with
  // Jira, NOT the closer. Crediting the closer collapses all resolutions onto
  // whoever clicks "close" (often one admin), the same volume-bias the Jira
  // mapping avoids. Skip when there is no assignee; never fall back to the closer.
  if (isResolved(event) && issue.assignee !== null) {
    // The assignee node was already added by the assigned_to block above.
    edges.push({
      fromExternalId: issueNode.externalId,
      toExternalId: String(issue.assignee.id),
      type: "resolved_by",
    });
  }

  return { nodes, edges };
}

// Maps a re-fetched PR to a pull_request node + author person node + authored
// edge. Safe to call for any action — idempotent via ON CONFLICT.
export function mapPullRequestEvent(pr: GithubRestPullRequest): GraphPayload {
  const prNode: GraphNode = {
    source: "github",
    externalId: String(pr.id),
    type: "pull_request",
    label: pr.title,
    properties: {
      number: pr.number,
      html_url: pr.html_url,
      state: pr.state,
      body: pr.body,
      merged: pr.merged,
    },
  };

  const author = personNode(pr.user);

  return {
    nodes: [prNode, author],
    edges: [
      {
        fromExternalId: prNode.externalId,
        toExternalId: author.externalId,
        type: "authored",
      },
    ],
  };
}

// Maps a re-fetched review + PR to a reviewed edge. Defensively upserts the PR
// node in case the pull_request.opened event hasn't been processed yet.
export function mapPullRequestReviewEvent(
  review: GithubRestPullRequestReview,
  pr: GithubRestPullRequest,
): GraphPayload {
  const prNode: GraphNode = {
    source: "github",
    externalId: String(pr.id),
    type: "pull_request",
    label: pr.title,
    properties: {
      number: pr.number,
      html_url: pr.html_url,
      state: pr.state,
      body: pr.body,
      merged: pr.merged,
    },
  };

  const reviewer = personNode(review.user);

  return {
    nodes: [prNode, reviewer],
    edges: [
      {
        fromExternalId: prNode.externalId,
        toExternalId: reviewer.externalId,
        type: "reviewed",
      },
    ],
  };
}
