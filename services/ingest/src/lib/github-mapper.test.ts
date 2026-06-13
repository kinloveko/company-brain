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
    const { issueNode } = mapIssueEvent({ action: "opened", issue: baseIssue });
    expect(issueNode.type).toBe("issue");
  });

  it("maps issueNode.label from issue.title", () => {
    const { issueNode } = mapIssueEvent({ action: "opened", issue: baseIssue });
    expect(issueNode.label).toBe("Fix the thing");
  });

  it("maps issueNode.externalId from String(issue.id)", () => {
    const { issueNode } = mapIssueEvent({ action: "opened", issue: baseIssue });
    expect(issueNode.externalId).toBe("1");
  });

  it("returns null personNode and edge when assignee is null", () => {
    const { personNode, edge } = mapIssueEvent({ action: "opened", issue: baseIssue });
    expect(personNode).toBeNull();
    expect(edge).toBeNull();
  });

  it("maps person node with type='person' when assignee present", () => {
    const issue = {
      ...baseIssue,
      assignee: { id: 101, login: "octocat", avatar_url: "https://avatars.githubusercontent.com/u/101" },
    };
    const { personNode } = mapIssueEvent({ action: "assigned", issue });
    expect(personNode?.type).toBe("person");
    expect(personNode?.label).toBe("octocat");
    expect(personNode?.externalId).toBe("101");
  });

  it("maps edge with type='assigned_to' when assignee present", () => {
    const issue = {
      ...baseIssue,
      assignee: { id: 101, login: "octocat", avatar_url: "https://avatars.githubusercontent.com/u/101" },
    };
    const { edge } = mapIssueEvent({ action: "assigned", issue });
    expect(edge?.type).toBe("assigned_to");
  });
});
