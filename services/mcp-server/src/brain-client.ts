import { z } from "zod";

const NodeRefSchema = z.object({
  id: z.string(),
  source: z.string(),
  type: z.string(),
  label: z.string(),
});

const FullNodeSchema = NodeRefSchema.extend({
  properties: z.record(z.unknown()),
});

const SearchResultSchema = NodeRefSchema.extend({
  score: z.number(),
  properties: z.record(z.unknown()),
});

const AskResponseSchema = z.object({
  answer: z.string(),
  sources: z.array(z.object({ id: z.string(), label: z.string() })),
});

const EntityContextSchema = z.object({
  found: z.boolean(),
  node: FullNodeSchema.nullable(),
  neighbors: z.array(NodeRefSchema),
  relationships: z.array(
    z.object({
      from_label: z.string(),
      relation: z.string(),
      to_label: z.string(),
    }),
  ),
});

const PersonRankSchema = z.object({
  person: z.object({ id: z.string(), label: z.string() }),
  score: z.number(),
  via: z.array(z.string()),
});

export type SearchResult = z.infer<typeof SearchResultSchema>;
export type AskResponse = z.infer<typeof AskResponseSchema>;
export type EntityContext = z.infer<typeof EntityContextSchema>;
export type PersonRank = z.infer<typeof PersonRankSchema>;

export class BrainError extends Error {
  constructor(
    message: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = "BrainError";
  }
}

export class BrainClient {
  constructor(private readonly baseUrl: string) {}

  searchBrain(query: string, limit?: number): Promise<SearchResult[]> {
    return this.post(
      "/search",
      { query, top_k: limit ?? 5 },
      z.array(SearchResultSchema),
    );
  }

  askBrain(question: string): Promise<AskResponse> {
    return this.post("/ask", { question }, AskResponseSchema);
  }

  getEntity(name: string): Promise<EntityContext> {
    return this.post("/entity", { name }, EntityContextSchema);
  }

  whoKnows(topic: string, limit?: number): Promise<PersonRank[]> {
    return this.post(
      "/who-knows",
      { topic, limit: limit ?? 5 },
      z.array(PersonRankSchema),
    );
  }

  private async post<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;

    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (cause) {
      throw new BrainError(
        `Cannot reach brain-ai at ${url}`,
        cause instanceof Error ? cause.message : String(cause),
      );
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new BrainError(
        `brain-ai ${path} returned HTTP ${res.status}`,
        text.slice(0, 500) || undefined,
      );
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch (cause) {
      throw new BrainError(
        `brain-ai ${path} returned invalid JSON`,
        cause instanceof Error ? cause.message : String(cause),
      );
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new BrainError(
        `brain-ai ${path} returned an unexpected response shape`,
        parsed.error.message,
      );
    }
    return parsed.data;
  }
}
