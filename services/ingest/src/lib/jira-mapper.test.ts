import { describe, expect, it } from "vitest";
import type { JiraIssueEvent } from "../schemas/jira.js";
import { mapJiraIssueEvent } from "./jira-mapper.js";

const assignee = { accountId: "acc-1", displayName: "Alice", emailAddress: "alice@example.com" };
const reporter = { accountId: "acc-2", displayName: "Bob", emailAddress: "bob@example.com" };

function makeEvent(overrides: Partial<JiraIssueEvent["issue"]["fields"]>): JiraIssueEvent {
  return {
    webhookEvent: "jira:issue_created",
    issue: {
      id: "10001",
      key: "PROJ-42",
      fields: {
        summary: "Fix the login bug",
        description: "Some detail",
        status: { name: "Open" },
        priority: { name: "High" },
        assignee: null,
        reporter: null,
        ...overrides,
      },
    },
  };
}

describe("mapJiraIssueEvent", () => {
  it("issue node has type='issue' and label from summary", () => {
    const { nodes } = mapJiraIssueEvent(makeEvent({}));
    expect(nodes[0]?.type).toBe("issue");
    expect(nodes[0]?.label).toBe("Fix the login bug");
  });

  it("issue node externalId from issue.id", () => {
    const { nodes } = mapJiraIssueEvent(makeEvent({}));
    expect(nodes[0]?.externalId).toBe("10001");
  });

  it("no assignee, no reporter → 1 node, 0 edges", () => {
    const { nodes, edges } = mapJiraIssueEvent(makeEvent({}));
    expect(nodes).toHaveLength(1);
    expect(edges).toHaveLength(0);
  });

  it("assignee only → 2 nodes, 1 assigned_to edge", () => {
    const { nodes, edges } = mapJiraIssueEvent(makeEvent({ assignee }));
    expect(nodes).toHaveLength(2);
    expect(edges).toHaveLength(1);
    expect(edges[0]?.type).toBe("assigned_to");
    expect(edges[0]?.toExternalId).toBe("acc-1");
  });

  it("reporter only → 2 nodes, 1 reported_by edge", () => {
    const { nodes, edges } = mapJiraIssueEvent(makeEvent({ reporter }));
    expect(nodes).toHaveLength(2);
    expect(edges).toHaveLength(1);
    expect(edges[0]?.type).toBe("reported_by");
    expect(edges[0]?.toExternalId).toBe("acc-2");
  });

  it("different assignee and reporter → 3 nodes, 2 edges", () => {
    const { nodes, edges } = mapJiraIssueEvent(makeEvent({ assignee, reporter }));
    expect(nodes).toHaveLength(3);
    expect(edges).toHaveLength(2);
    expect(edges.map((e) => e.type)).toContain("assigned_to");
    expect(edges.map((e) => e.type)).toContain("reported_by");
  });

  it("same person as assignee and reporter → 2 nodes, 2 edges (node deduped by externalId)", () => {
    const same = { accountId: "acc-1", displayName: "Alice", emailAddress: "alice@example.com" };
    const { nodes, edges } = mapJiraIssueEvent(makeEvent({ assignee: same, reporter: same }));
    expect(nodes).toHaveLength(2);
    expect(edges).toHaveLength(2);
  });

  it("person externalId from accountId", () => {
    const { nodes } = mapJiraIssueEvent(makeEvent({ assignee }));
    const person = nodes.find((n) => n.type === "person");
    expect(person?.externalId).toBe("acc-1");
    expect(person?.label).toBe("Alice");
  });
});

// The actor who clicks Done (top-level webhook `user`) — deliberately a
// different person than the assignee, to prove resolved_by ignores the actor.
const actor = { accountId: "acc-actor", displayName: "Admin", emailAddress: "admin@example.com" };

function makeDoneTransition(
  overrides: {
    assignee?: JiraIssueEvent["issue"]["fields"]["assignee"];
    statusCategoryKey?: string;
  } = {},
): JiraIssueEvent {
  const base = makeEvent({
    assignee: "assignee" in overrides ? overrides.assignee : assignee,
    status: { name: "Done", statusCategory: { key: overrides.statusCategoryKey ?? "done" } },
  });
  return {
    ...base,
    webhookEvent: "jira:issue_updated",
    user: actor,
  };
}

describe("mapJiraIssueEvent resolved_by", () => {
  it("done-category transition → resolved_by points to the assignee, not the actor", () => {
    const { nodes, edges } = mapJiraIssueEvent(makeDoneTransition());
    const resolved = edges.find((e) => e.type === "resolved_by");
    expect(resolved?.toExternalId).toBe("acc-1"); // assignee, not acc-actor
    expect(nodes.find((n) => n.externalId === "acc-1")?.label).toBe("Alice");
    expect(edges.some((e) => e.toExternalId === "acc-actor")).toBe(false);
  });

  it("transition to non-done category → no resolved_by", () => {
    const { edges } = mapJiraIssueEvent(makeDoneTransition({ statusCategoryKey: "indeterminate" }));
    expect(edges.find((e) => e.type === "resolved_by")).toBeUndefined();
  });

  it("done transition with no assignee → no resolved_by (null-safe)", () => {
    const { edges } = mapJiraIssueEvent(makeDoneTransition({ assignee: null }));
    expect(edges.find((e) => e.type === "resolved_by")).toBeUndefined();
  });

  it("done status on issue_created (not updated) → no resolved_by", () => {
    const event = makeEvent({
      assignee,
      status: { name: "Done", statusCategory: { key: "done" } },
    });
    const { edges } = mapJiraIssueEvent({ ...event, user: actor });
    expect(edges.find((e) => e.type === "resolved_by")).toBeUndefined();
  });
});
