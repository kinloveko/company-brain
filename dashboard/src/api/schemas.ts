import { z } from "zod";

// GET /stats
export const TypeCountSchema = z.object({
  type: z.string(),
  count: z.number().int(),
});

export const SourceCountSchema = z.object({
  source: z.string(),
  count: z.number().int(),
});

export const StaleItemSchema = z.object({
  id: z.string(),
  source: z.string(),
  type: z.string(),
  label: z.string(),
  updated_at: z.string(),
});

export const StatsResponseSchema = z.object({
  by_type: z.array(TypeCountSchema),
  by_source: z.array(SourceCountSchema),
  stale_items: z.array(StaleItemSchema),
});

// GET /recent
export const RecentNodeSchema = z.object({
  id: z.string(),
  source: z.string(),
  type: z.string(),
  label: z.string(),
  created_at: z.string(),
});

export const RecentResponseSchema = z.array(RecentNodeSchema);

// POST /search
export const SearchResultSchema = z.object({
  id: z.string(),
  source: z.string(),
  type: z.string(),
  label: z.string(),
  score: z.number(),
  properties: z.record(z.unknown()),
});

export const SearchResponseSchema = z.array(SearchResultSchema);

// POST /who-knows
export const PersonRefSchema = z.object({
  id: z.string(),
  label: z.string(),
  source: z.string(),
  external_id: z.string(),
});

export const PersonRankSchema = z.object({
  person: PersonRefSchema,
  score: z.number(),
  via: z.array(z.string()),
});

export const WhoKnowsResponseSchema = z.array(PersonRankSchema);

// POST /ask
export const KeyPropertiesSchema = z.object({
  status: z.string().nullable(),
  priority: z.string().nullable(),
  key: z.string().nullable(),
  number: z.string().nullable(),
});

export const SourceCitationSchema = z.object({
  id: z.string(),
  label: z.string(),
  type: z.string(),
  source: z.string(),
  key_properties: KeyPropertiesSchema,
});

export const AskResponseSchema = z.object({
  answer: z.string(),
  sources: z.array(SourceCitationSchema),
});

// Inferred types — single source of truth
export type StatsResponse = z.infer<typeof StatsResponseSchema>;
export type RecentNode = z.infer<typeof RecentNodeSchema>;
export type SearchResult = z.infer<typeof SearchResultSchema>;
export type PersonRank = z.infer<typeof PersonRankSchema>;
export type AskResponse = z.infer<typeof AskResponseSchema>;
export type SourceCitation = z.infer<typeof SourceCitationSchema>;
