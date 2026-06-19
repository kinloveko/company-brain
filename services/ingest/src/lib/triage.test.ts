import { describe, expect, it, vi } from "vitest";
import { confidentWinner, runAutoTriage, type TriageDeps } from "./triage.js";
import type { PersonRank } from "./brain-client.js";
import type { CreateJiraIssueInput } from "./jira-client.js";

function firstCreateInput(deps: TriageDeps): CreateJiraIssueInput {
  const mock = deps.createIssue as ReturnType<typeof vi.fn>;
  const call = mock.mock.calls[0];
  if (call === undefined) throw new Error("createIssue was not called");
  return call[0] as CreateJiraIssueInput;
}

function person(
  label: string,
  score: number,
  source = "jira",
  externalId = "acc-1",
): PersonRank {
  return {
    person: { id: `id-${label}`, label, source, external_id: externalId },
    score,
    via: [],
  };
}

function openedEvent(id = 101, title = "Login fails", body = "details"): unknown {
  return {
    action: "opened",
    issue: {
      id,
      number: 7,
      title,
      body,
      html_url: "https://github.com/o/r/issues/7",
      state: "open",
      assignee: null,
    },
  };
}

const noopLog = { info: () => {}, warn: () => {}, error: () => {} };

const MIN = 0.7;
const MARGIN = 0.15;

function makeDeps(overrides: Partial<TriageDeps> = {}): TriageDeps {
  return {
    whoKnows: vi.fn().mockResolvedValue([]),
    createIssue: vi.fn().mockResolvedValue({
      ok: true,
      key: "KAN-99",
      url: "https://x.atlassian.net/browse/KAN-99",
    }),
    hasTriggered: vi.fn().mockResolvedValue(false),
    recordTrigger: vi.fn().mockResolvedValue(undefined),
    autoAssign: false,
    confidenceMinScore: MIN,
    confidenceMargin: MARGIN,
    log: noopLog,
    ...overrides,
  };
}

describe("confidentWinner", () => {
  it("returns the top when it clears minScore and beats #2 by margin", () => {
    const w = confidentWinner([person("A", 1.2), person("B", 0.4)], MIN, MARGIN);
    expect(w?.person.label).toBe("A");
  });

  it("returns a lone qualifier that clears minScore", () => {
    expect(confidentWinner([person("A", 0.8)], MIN, MARGIN)?.person.label).toBe("A");
  });

  it("returns null when the top score is below minScore (one weak match)", () => {
    // amendment 3: a single ticket grazing the relevance bar is not enough.
    expect(confidentWinner([person("A", 0.5)], MIN, MARGIN)).toBeNull();
  });

  it("returns null when top does not beat #2 by the margin", () => {
    expect(confidentWinner([person("A", 0.8), person("B", 0.7)], MIN, MARGIN)).toBeNull();
  });

  it("returns null for an empty ranking", () => {
    expect(confidentWinner([], MIN, MARGIN)).toBeNull();
  });
});

describe("runAutoTriage", () => {
  it("skips non-opened actions without creating a ticket", async () => {
    const deps = makeDeps();
    const raw = { ...(openedEvent() as object), action: "edited" };
    const outcome = await runAutoTriage(raw, deps);
    expect(outcome).toEqual({ action: "skipped", reason: "not-opened" });
    expect(deps.createIssue).not.toHaveBeenCalled();
  });

  it("checks idempotency BEFORE createIssue — redelivery creates nothing", async () => {
    const deps = makeDeps({ hasTriggered: vi.fn().mockResolvedValue(true) });
    const outcome = await runAutoTriage(openedEvent(), deps);
    expect(outcome).toEqual({ action: "skipped", reason: "already-triggered" });
    expect(deps.hasTriggered).toHaveBeenCalledTimes(1);
    expect(deps.createIssue).not.toHaveBeenCalled();
    expect(deps.recordTrigger).not.toHaveBeenCalled();
  });

  it("assigns a confident Jira winner when AUTO_ASSIGN is on", async () => {
    const deps = makeDeps({
      autoAssign: true,
      whoKnows: vi.fn().mockResolvedValue([person("Auth Bot", 3, "jira", "acc-auth")]),
    });
    const outcome = await runAutoTriage(openedEvent(), deps);

    expect(outcome).toEqual({ action: "assigned", key: "KAN-99", assignee: "acc-auth" });
    const input = firstCreateInput(deps);
    expect(input.assigneeAccountId).toBe("acc-auth");
    expect(deps.recordTrigger).toHaveBeenCalledWith("101", "KAN-99", "Login fails");
  });

  it("does not assign a confident GitHub winner (no Jira identity), flags it", async () => {
    const deps = makeDeps({
      autoAssign: true,
      whoKnows: vi
        .fn()
        .mockResolvedValue([person("octocat", 3, "github", "555")]),
    });
    const outcome = await runAutoTriage(openedEvent(), deps);

    expect(outcome.action).toBe("suggested");
    const input = firstCreateInput(deps);
    expect(input.assigneeAccountId).toBeUndefined();
    expect(input.description).toContain("no Jira identity");
  });

  it("low confidence → unassigned ticket flagged for manual triage", async () => {
    const deps = makeDeps({
      autoAssign: true,
      whoKnows: vi.fn().mockResolvedValue([person("A", 0.5)]),
    });
    const outcome = await runAutoTriage(openedEvent(), deps);

    expect(outcome).toEqual({
      action: "suggested",
      key: "KAN-99",
      suggestedOwner: null,
    });
    const input = firstCreateInput(deps);
    expect(input.assigneeAccountId).toBeUndefined();
    expect(input.description).toContain("needs manual triage");
    expect(deps.recordTrigger).toHaveBeenCalled();
  });

  it("confident but AUTO_ASSIGN off → suggest-only, owner logged, unassigned", async () => {
    const deps = makeDeps({
      autoAssign: false,
      whoKnows: vi.fn().mockResolvedValue([person("Auth Bot", 3, "jira", "acc-auth")]),
    });
    const outcome = await runAutoTriage(openedEvent(), deps);

    expect(outcome).toEqual({
      action: "suggested",
      key: "KAN-99",
      suggestedOwner: "Auth Bot",
    });
    const input = firstCreateInput(deps);
    expect(input.assigneeAccountId).toBeUndefined();
    expect(input.description).toContain("auto-assign disabled");
  });

  it("whoKnows failure → logged, no ticket, does not throw", async () => {
    const errlog = { ...noopLog, error: vi.fn() };
    const deps = makeDeps({
      whoKnows: vi.fn().mockRejectedValue(new Error("brain-ai down")),
      log: errlog,
    });
    const outcome = await runAutoTriage(openedEvent(), deps);

    expect(outcome).toEqual({ action: "skipped", reason: "decide-failed" });
    expect(deps.createIssue).not.toHaveBeenCalled();
    expect(errlog.error).toHaveBeenCalled();
  });

  it("createIssue failure → logged, no triggered edge, does not throw", async () => {
    const errlog = { ...noopLog, error: vi.fn() };
    const deps = makeDeps({
      autoAssign: true,
      whoKnows: vi.fn().mockResolvedValue([person("Auth Bot", 3, "jira", "acc-auth")]),
      createIssue: vi.fn().mockResolvedValue({ ok: false, status: 400, message: "bad" }),
      log: errlog,
    });
    const outcome = await runAutoTriage(openedEvent(), deps);

    expect(outcome).toEqual({ action: "skipped", reason: "create-failed" });
    expect(deps.recordTrigger).not.toHaveBeenCalled();
    expect(errlog.error).toHaveBeenCalled();
  });
});
