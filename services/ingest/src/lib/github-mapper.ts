import type { IssueEvent } from "../schemas/github.js";

export interface NodeParams {
  source: string;
  externalId: string;
  type: string;
  label: string;
  properties: Record<string, unknown>;
}

export interface EdgeParams {
  type: string;
}

export interface MappedIssueEvent {
  issueNode: NodeParams;
  personNode: NodeParams | null;
  edge: EdgeParams | null;
}

export function mapIssueEvent(event: IssueEvent): MappedIssueEvent {
  const { issue } = event;

  const issueNode: NodeParams = {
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
    return { issueNode, personNode: null, edge: null };
  }

  const personNode: NodeParams = {
    source: "github",
    externalId: String(issue.assignee.id),
    type: "person",
    label: issue.assignee.login,
    properties: {
      login: issue.assignee.login,
      avatar_url: issue.assignee.avatar_url,
    },
  };

  return { issueNode, personNode, edge: { type: "assigned_to" } };
}
