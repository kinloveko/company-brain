import type { GraphEdge, GraphNode, GraphPayload } from "./adapter.js";
import type { GithubUser, IssueEvent } from "../schemas/github.js";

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

  if (isResolved(event) && event.sender) {
    nodes.push(personNode(event.sender));
    edges.push({
      fromExternalId: issueNode.externalId,
      toExternalId: String(event.sender.id),
      type: "resolved_by",
    });
  }

  return { nodes, edges };
}
