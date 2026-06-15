import type { GraphPayload, ParseResult, SourceAdapter } from "../lib/adapter.js";
import { mapGCalEvent } from "../lib/gcal-mapper.js";
import { GCalEventSchema, type GCalEvent } from "../schemas/gcal.js";

export class GCalAdapter implements SourceAdapter<GCalEvent> {
  readonly source = "gcal";

  // Polling adapter — no inbound request to verify. Always returns true.
  verify(): boolean {
    return true;
  }

  parse(payload: unknown): ParseResult<GCalEvent> {
    const result = GCalEventSchema.safeParse(payload);
    if (!result.success) {
      return { success: false, errors: result.error.flatten().fieldErrors as Record<string, string[]> };
    }
    return { success: true, data: result.data };
  }

  toGraph(parsed: GCalEvent): GraphPayload {
    return mapGCalEvent(parsed);
  }
}

export const gcalAdapter = new GCalAdapter();
