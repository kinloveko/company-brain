import type { GraphPayload, ParseResult, SourceAdapter } from "../lib/adapter.js";
import { mapIssueEvent } from "../lib/github-mapper.js";
import { verifyGithubSignature } from "../lib/hmac.js";
import { IssueEventSchema, type IssueEvent } from "../schemas/github.js";

export class GithubAdapter implements SourceAdapter<IssueEvent> {
  readonly source = "github";

  constructor(private readonly secret: string) {}

  verify(
    rawBody: Buffer,
    headers: Readonly<Record<string, string | string[] | undefined>>,
  ): boolean {
    const sig = headers["x-hub-signature-256"];
    if (typeof sig !== "string") return false;
    return verifyGithubSignature(this.secret, rawBody, sig);
  }

  parse(payload: unknown): ParseResult<IssueEvent> {
    const result = IssueEventSchema.safeParse(payload);
    if (!result.success) {
      return { success: false, errors: result.error.flatten().fieldErrors as Record<string, string[]> };
    }
    return { success: true, data: result.data };
  }

  toGraph(parsed: IssueEvent): GraphPayload {
    return mapIssueEvent(parsed);
  }
}

