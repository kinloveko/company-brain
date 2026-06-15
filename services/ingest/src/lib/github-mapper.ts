import type { GraphPayload } from "./adapter.js";
import type { IssueEvent } from "../schemas/github.js";

export function mapIssueEvent(event: IssueEvent): GraphPayload {
  const { issue } = event;

  const issueNode = {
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

  if (issue.assignee === null) {
    return { nodes: [issueNode], edges: [] };
  }

  const personNode = {
    source: "github",
    externalId: String(issue.assignee.id),
    type: "person",
    label: issue.assignee.login,
    properties: {
      login: issue.assignee.login,
      avatar_url: issue.assignee.avatar_url,
    },
  };

  return {
    nodes: [issueNode, personNode],
    edges: [{ fromExternalId: issueNode.externalId, toExternalId: personNode.externalId, type: "assigned_to" }],
  };
}
