import { z } from "zod";

// Response is an untrusted boundary — validate before use.
const PersonRefSchema = z.object({
  id: z.string(),
  label: z.string(),
  source: z.string(),
  external_id: z.string(),
});

const PersonRankSchema = z.object({
  person: PersonRefSchema,
  score: z.number(),
  via: z.array(z.string()),
});

export type PersonRank = z.infer<typeof PersonRankSchema>;

const RankingSchema = z.array(PersonRankSchema);

export interface WhoKnowsOptions {
  relation?: string;
  limit?: number;
}

const EmbedResponseSchema = z.object({ embedded: z.number() });

export interface BrainClient {
  whoKnows(topic: string, opts?: WhoKnowsOptions): Promise<PersonRank[]>;
  embedNodes(nodeIds: string[]): Promise<number>;
}

export function createBrainClient(baseUrl: string): BrainClient {
  const root = baseUrl.replace(/\/+$/, "");
  return {
    async whoKnows(topic, opts = {}): Promise<PersonRank[]> {
      const body: Record<string, unknown> = { topic };
      if (opts.relation !== undefined) body["relation"] = opts.relation;
      if (opts.limit !== undefined) body["limit"] = opts.limit;

      const res = await fetch(`${root}/who-knows`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(`brain-ai /who-knows failed (HTTP ${res.status})`);
      }
      const parsed = RankingSchema.safeParse(await res.json());
      if (!parsed.success) {
        throw new Error("brain-ai /who-knows returned an unexpected shape");
      }
      return parsed.data;
    },

    async embedNodes(nodeIds): Promise<number> {
      if (nodeIds.length === 0) return 0;
      const res = await fetch(`${root}/embed-node`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ node_ids: nodeIds }),
      });
      if (!res.ok) {
        throw new Error(`brain-ai /embed-node failed (HTTP ${res.status})`);
      }
      const parsed = EmbedResponseSchema.safeParse(await res.json());
      if (!parsed.success) {
        throw new Error("brain-ai /embed-node returned an unexpected shape");
      }
      return parsed.data.embedded;
    },
  };
}
