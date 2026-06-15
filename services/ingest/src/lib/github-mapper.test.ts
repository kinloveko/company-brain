import { describe, expect, it } from "vitest";
import type { IssueEvent } from "../schemas/github.js";
import { mapIssueEvent } from "./github-mapper.js";

const baseIssue: IssueEvent["issue"] = {
  id: 1,
  number: 42,
  title: "Fix the thing",
  body: "Some description",
  html_url: "https://github.com/owner/repo/issues/42",
  state: "open",
  assignee: null,
};

describe("mapIssueEvent", () => {
  it("maps issue node with type='issue'", () => {
    const { nodes } = mapIssueEvent({ action: "opened", issue: baseIssue });
    expect(nodes[0]?.type).toBe("issue");
  });

  it("maps nodes[0].label from issue.title", () => {
    const { nodes } = mapIssueEvent({ action: "opened", issue: baseIssue });
    expect(nodes[0]?.label).toBe("Fix the thing");
  });

  it("maps nodes[0].externalId from String(issue.id)", () => {
    const { nodes } = mapIssueEvent({ action: "opened", issue: baseIssue });
    expect(nodes[0]?.externalId).toBe("1");
  });

  it("returns one node and no edges when assignee is null", () => {
    const { nodes, edges } = mapIssueEvent({ action: "opened", issue: baseIssue });
    expect(nodes).toHaveLength(1);
    expect(edges).toHaveLength(0);
  });

  it("maps person node with type='person' when assignee present", () => {
    const issue = {
      ...baseIssue,
      assignee: { id: 101, login: "octocat", avatar_url: "https://avatars.githubusercontent.com/u/101" },
    };
    const { nodes } = mapIssueEvent({ action: "assigned", issue });
    const person = nodes.find((n) => n.type === "person");
    expect(person?.type).toBe("person");
    expect(person?.label).toBe("octocat");
    expect(person?.externalId).toBe("101");
  });

  it("maps edge with type='assigned_to' when assignee present", () => {
    const issue = {
      ...baseIssue,
      assignee: { id: 101, login: "octocat", avatar_url: "https://avatars.githubusercontent.com/u/101" },
    };
    const { edges } = mapIssueEvent({ action: "assigned", issue });
    expect(edges[0]?.type).toBe("assigned_to");
    expect(edges[0]?.fromExternalId).toBe("1");
    expect(edges[0]?.toExternalId).toBe("101");
  });
});
