export interface EmbedLogger {
  info(obj: object): void;
  error(obj: object): void;
}

export interface EmbedDeps {
  embedNodes(nodeIds: string[]): Promise<number>;
  log: EmbedLogger;
}

// Best-effort embedding of freshly upserted nodes. The nodes are already
// stored; embedding only adds semantic-search visibility. Retry/backoff lives
// at the Voyage boundary (VoyageEmbedder._embed_batch). Never throws — an
// embed failure must not fail the ingest job or block triage.
export async function runAutoEmbed(
  nodeIds: string[],
  deps: EmbedDeps,
): Promise<void> {
  if (nodeIds.length === 0) return;
  try {
    const embedded = await deps.embedNodes(nodeIds);
    deps.log.info({ msg: "embed.done", requested: nodeIds.length, embedded });
  } catch (err) {
    deps.log.error({ msg: "embed.failed", nodeIds, err });
  }
}
