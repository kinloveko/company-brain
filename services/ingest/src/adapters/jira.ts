import { timingSafeEqual } from "crypto";
import type { GraphPayload, ParseResult, SourceAdapter } from "../lib/adapter.js";
import { mapJiraIssueEvent } from "../lib/jira-mapper.js";
import { JiraIssueEventSchema, type JiraIssueEvent } from "../schemas/jira.js";

export class JiraAdapter implements SourceAdapter<JiraIssueEvent> {
  readonly source = "jira";

  constructor(private readonly secret: string) {}

  verify(
    _rawBody: Buffer,
    _headers: Readonly<Record<string, string | string[] | undefined>>,
    query?: Readonly<Record<string, string | string[] | undefined>>,
  ): boolean {
    const token = query?.["token"];
    if (typeof token !== "string") return false;
    const a = Buffer.from(token);
    const b = Buffer.from(this.secret);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  parse(payload: unknown): ParseResult<JiraIssueEvent> {
    const result = JiraIssueEventSchema.safeParse(payload);
    if (!result.success) {
      return { success: false, errors: result.error.flatten().fieldErrors as Record<string, string[]> };
    }
    return { success: true, data: result.data };
  }

  toGraph(parsed: JiraIssueEvent): GraphPayload {
    return mapJiraIssueEvent(parsed);
  }
}
