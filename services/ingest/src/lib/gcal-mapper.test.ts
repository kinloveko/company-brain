import { describe, expect, it } from "vitest";
import type { GCalEvent } from "../schemas/gcal.js";
import { mapGCalEvent } from "./gcal-mapper.js";

const baseEvent: GCalEvent = {
  id: "evt-1",
  summary: "Team sync",
  description: "Weekly standup",
  htmlLink: "https://calendar.google.com/event?eid=evt-1",
  status: "confirmed",
  start: { dateTime: "2026-06-15T10:00:00Z" },
  end: { dateTime: "2026-06-15T10:30:00Z" },
  attendees: undefined,
};

describe("mapGCalEvent", () => {
  it("event node has type='event' and label from summary", () => {
    const { nodes } = mapGCalEvent(baseEvent);
    expect(nodes[0]?.type).toBe("meeting");
    expect(nodes[0]?.label).toBe("Team sync");
  });

  it("event node externalId from event.id", () => {
    const { nodes } = mapGCalEvent(baseEvent);
    expect(nodes[0]?.externalId).toBe("evt-1");
  });

  it("null summary falls back to '(no title)'", () => {
    const { nodes } = mapGCalEvent({ ...baseEvent, summary: null });
    expect(nodes[0]?.label).toBe("(no title)");
  });

  it("missing summary falls back to '(no title)'", () => {
    const { nodes } = mapGCalEvent({ ...baseEvent, summary: undefined });
    expect(nodes[0]?.label).toBe("(no title)");
  });

  it("no attendees → 1 node, 0 edges", () => {
    const { nodes, edges } = mapGCalEvent(baseEvent);
    expect(nodes).toHaveLength(1);
    expect(edges).toHaveLength(0);
  });

  it("self=true attendee is skipped", () => {
    const event = { ...baseEvent, attendees: [{ email: "me@example.com", self: true }] };
    const { nodes, edges } = mapGCalEvent(event);
    expect(nodes).toHaveLength(1);
    expect(edges).toHaveLength(0);
  });

  it("attendee without displayName uses email as label", () => {
    const event = { ...baseEvent, attendees: [{ email: "bob@example.com", displayName: null }] };
    const { nodes } = mapGCalEvent(event);
    const person = nodes.find((n) => n.type === "person");
    expect(person?.label).toBe("bob@example.com");
  });

  it("attendee with displayName uses displayName as label", () => {
    const event = { ...baseEvent, attendees: [{ email: "bob@example.com", displayName: "Bob" }] };
    const { nodes } = mapGCalEvent(event);
    const person = nodes.find((n) => n.type === "person");
    expect(person?.label).toBe("Bob");
    expect(person?.externalId).toBe("bob@example.com");
  });

  it("two attendees → 3 nodes, 2 attended_by edges", () => {
    const event = {
      ...baseEvent,
      attendees: [
        { email: "alice@example.com", displayName: "Alice" },
        { email: "bob@example.com", displayName: "Bob" },
      ],
    };
    const { nodes, edges } = mapGCalEvent(event);
    expect(nodes).toHaveLength(3);
    expect(edges).toHaveLength(2);
    expect(edges.every((e) => e.type === "attended_by")).toBe(true);
  });

  it("missing end time → event node still produced with end=null", () => {
    const { nodes } = mapGCalEvent({ ...baseEvent, end: undefined });
    expect(nodes[0]?.type).toBe("meeting");
    expect((nodes[0]?.properties as Record<string, unknown>)["end"]).toBeNull();
  });

  it("all-day event uses date instead of dateTime", () => {
    const event = { ...baseEvent, start: { date: "2026-06-15" }, end: { date: "2026-06-15" } };
    const { nodes } = mapGCalEvent(event);
    expect((nodes[0]?.properties as Record<string, unknown>)["start"]).toBe("2026-06-15");
  });
});
