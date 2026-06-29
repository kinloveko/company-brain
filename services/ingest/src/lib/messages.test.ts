import { describe, it, expect, vi } from "vitest";

vi.mock("../env.js", () => ({
  env: { AWS_REGION: "ap-southeast-1" },
}));

import { IngestMessageSchema } from "./messages.js";
import { InMemoryQueue } from "./queue.js";

describe("IngestMessageSchema", () => {
  it("accepts jira and github issue locators", () => {
    expect(IngestMessageSchema.safeParse({ source: "jira", id: "1" }).success).toBe(true);
    expect(
      IngestMessageSchema.safeParse({ source: "github", repo: "o/r", number: 1, action: "opened" }).success,
    ).toBe(true);
  });

  it("legacy github message (no eventType) parses successfully as issue", () => {
    const result = IngestMessageSchema.safeParse({ source: "github", repo: "o/r", number: 1, action: "opened" });
    expect(result.success).toBe(true);
    if (result.success && result.data.source === "github") {
      expect(result.data.eventType).toBe("issue");
    }
  });

  it("accepts github pull_request message", () => {
    expect(
      IngestMessageSchema.safeParse({
        source: "github",
        eventType: "pull_request",
        repo: "o/r",
        number: 99,
        action: "opened",
      }).success,
    ).toBe(true);
  });

  it("accepts github pull_request_review message", () => {
    expect(
      IngestMessageSchema.safeParse({
        source: "github",
        eventType: "pull_request_review",
        repo: "o/r",
        prNumber: 99,
        reviewId: 7890,
      }).success,
    ).toBe(true);
  });

  it("rejects unknown source and missing fields", () => {
    expect(IngestMessageSchema.safeParse({ source: "gcal", id: "1" }).success).toBe(false);
    expect(IngestMessageSchema.safeParse({ source: "github", repo: "o/r" }).success).toBe(false);
    expect(IngestMessageSchema.safeParse({ source: "jira" }).success).toBe(false);
  });
});

describe("InMemoryQueue", () => {
  it("collects enqueued messages", async () => {
    const q = new InMemoryQueue();
    await q.enqueue({ source: "jira", id: "1" });
    await q.enqueue({ source: "github", eventType: "issue", repo: "o/r", number: 2, action: "closed" });
    expect(q.messages).toEqual([
      { source: "jira", id: "1" },
      { source: "github", eventType: "issue", repo: "o/r", number: 2, action: "closed" },
    ]);
  });
});
