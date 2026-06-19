import { db } from "../db.js";
import type { GraphEdge, GraphNode } from "./adapter.js";

// Returns the UUIDs of the upserted nodes (deduped, insertion order) so the
// caller can trigger embedding for exactly those nodes.
export async function upsertGraph(
  nodes: GraphNode[],
  edges: GraphEdge[],
): Promise<string[]> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");

    const uuidByExternalId = new Map<string, string>();
    const nodeIds: string[] = [];
    for (const node of nodes) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO nodes (source, external_id, type, label, properties)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (source, external_id)
         DO UPDATE SET label = EXCLUDED.label, properties = EXCLUDED.properties, updated_at = now()
         RETURNING id`,
        [node.source, node.externalId, node.type, node.label, JSON.stringify(node.properties)],
      );
      const id = rows[0]?.id;
      if (id === undefined) throw new Error(`node upsert returned no id for externalId=${node.externalId}`);
      if (!uuidByExternalId.has(node.externalId)) nodeIds.push(id);
      uuidByExternalId.set(node.externalId, id);
    }

    for (const edge of edges) {
      const fromId = uuidByExternalId.get(edge.fromExternalId);
      const toId = uuidByExternalId.get(edge.toExternalId);
      if (fromId === undefined || toId === undefined) {
        throw new Error(`edge references unknown externalId: ${edge.fromExternalId} → ${edge.toExternalId}`);
      }
      await client.query(
        `INSERT INTO edges (from_id, to_id, type) VALUES ($1, $2, $3) ON CONFLICT (from_id, to_id, type) DO NOTHING`,
        [fromId, toId, edge.type],
      );
    }

    await client.query("COMMIT");
    return nodeIds;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
