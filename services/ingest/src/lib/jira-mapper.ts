import type { GraphEdge, GraphNode, GraphPayload } from "./adapter.js";
import type { JiraIssueEvent, JiraPerson } from "../schemas/jira.js";

function personNode(person: JiraPerson): GraphNode {
  return {
    source: "jira",
    externalId: person.accountId,
    type: "person",
    label: person.displayName,
    properties: {
      accountId: person.accountId,
      emailAddress: person.emailAddress ?? null,
      avatarUrls: person.avatarUrls ?? null,
    },
  };
}

export function mapJiraIssueEvent(event: JiraIssueEvent): GraphPayload {
  const { issue } = event;
  const { fields } = issue;

  const issueNode: GraphNode = {
    source: "jira",
    externalId: issue.id,
    type: "issue",
    label: fields.summary,
    properties: {
      key: issue.key,
      status: fields.status.name,
      priority: fields.priority?.name ?? null,
      description: fields.description ?? null,
    },
  };

  const nodes: GraphNode[] = [issueNode];
  const edges: GraphEdge[] = [];

  if (fields.assignee !== null) {
    nodes.push(personNode(fields.assignee));
    edges.push({ fromExternalId: issue.id, toExternalId: fields.assignee.accountId, type: "assigned_to" });
  }

  if (fields.reporter !== null && fields.reporter.accountId !== fields.assignee?.accountId) {
    nodes.push(personNode(fields.reporter));
    edges.push({ fromExternalId: issue.id, toExternalId: fields.reporter.accountId, type: "reported_by" });
  } else if (fields.reporter !== null && fields.reporter.accountId === fields.assignee?.accountId) {
    edges.push({ fromExternalId: issue.id, toExternalId: fields.reporter.accountId, type: "reported_by" });
  }

  return { nodes, edges };
}
