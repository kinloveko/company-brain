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

const assignee = { id: 101, login: "octocat", avatar_url: "https://avatars.githubusercontent.com/u/101" };
const closer = { id: 202, login: "closer", avatar_url: "https://avatars.githubusercontent.com/u/202" };

describe("mapIssueEvent resolved_by", () => {
  it("plain issue closed by someone other than assignee → resolved_by to closer + assigned_to to assignee", () => {
    const { nodes, edges } = mapIssueEvent({
      action: "closed",
      issue: { ...baseIssue, state: "closed", assignee },
      sender: closer,
    });
    const resolved = edges.find((e) => e.type === "resolved_by");
    const assigned = edges.find((e) => e.type === "assigned_to");
    expect(resolved?.toExternalId).toBe("202");
    expect(assigned?.toExternalId).toBe("101");
    expect(nodes.filter((n) => n.type === "person").map((n) => n.externalId).sort()).toEqual(["101", "202"]);
  });

  it("merged PR closed → resolved_by to closer", () => {
    const { edges } = mapIssueEvent({
      action: "closed",
      issue: { ...baseIssue, state: "closed", merged: true },
      sender: closer,
    });
    expect(edges.find((e) => e.type === "resolved_by")?.toExternalId).toBe("202");
  });

  it("PR closed without merging → no resolved_by", () => {
    const { edges } = mapIssueEvent({
      action: "closed",
      issue: { ...baseIssue, state: "closed", merged: false },
      sender: closer,
    });
    expect(edges.find((e) => e.type === "resolved_by")).toBeUndefined();
  });

  it("non-closed action → no resolved_by", () => {
    const { edges } = mapIssueEvent({
      action: "edited",
      issue: { ...baseIssue, assignee },
      sender: closer,
    });
    expect(edges.find((e) => e.type === "resolved_by")).toBeUndefined();
  });

  it("closed with null sender → no resolved_by (null-safe)", () => {
    const { edges } = mapIssueEvent({
      action: "closed",
      issue: { ...baseIssue, state: "closed" },
      sender: null,
    });
    expect(edges.find((e) => e.type === "resolved_by")).toBeUndefined();
  });

  it("redelivery: mapping the same closed event twice yields identical single resolved_by edge", () => {
    const event = {
      action: "closed",
      issue: { ...baseIssue, state: "closed" },
      sender: closer,
    };
    const first = mapIssueEvent(event);
    const second = mapIssueEvent(event);
    expect(first.edges.filter((e) => e.type === "resolved_by")).toHaveLength(1);
    expect(second.edges).toEqual(first.edges);
  });
});
