import type { GraphEdge, GraphNode, GraphPayload } from "./adapter.js";
import type { GCalEvent } from "../schemas/gcal.js";

export function mapGCalEvent(event: GCalEvent): GraphPayload {
  const eventNode: GraphNode = {
    source: "gcal",
    externalId: event.id,
    type: "meeting",
    label: event.summary ?? "(no title)",
    properties: {
      start: event.start.dateTime ?? event.start.date ?? null,
      end: event.end?.dateTime ?? event.end?.date ?? null,
      htmlLink: event.htmlLink ?? null,
      status: event.status ?? null,
      description: event.description ?? null,
    },
  };

  const nodes: GraphNode[] = [eventNode];
  const edges: GraphEdge[] = [];

  for (const attendee of event.attendees ?? []) {
    if (attendee.self === true) continue;

    const personNode: GraphNode = {
      source: "gcal",
      externalId: attendee.email,
      type: "person",
      label: attendee.displayName ?? attendee.email,
      properties: {
        email: attendee.email,
        responseStatus: attendee.responseStatus ?? null,
      },
    };

    nodes.push(personNode);
    edges.push({ fromExternalId: event.id, toExternalId: attendee.email, type: "attended_by" });
  }

  return { nodes, edges };
}
