import { db } from "../db.js";

// Idempotency probe: has this GitHub issue already triggered a ticket?
// Checked BEFORE any Jira write so a redelivered webhook never creates one.
export async function hasTriggered(githubExternalId: string): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1
       FROM edges e
       JOIN nodes g ON g.id = e.from_id
      WHERE g.source = 'github'
        AND g.external_id = $1
        AND e.type = 'triggered'
      LIMIT 1`,
    [githubExternalId],
  );
  return rows.length > 0;
}

// Records github_issue --triggered--> jira_issue. Creates a minimal jira node
// for the new ticket (a later Jira webhook enriches it via ON CONFLICT). The
// edge is the idempotency marker; ON CONFLICT DO NOTHING keeps it singular.
export async function recordTrigger(
  githubExternalId: string,
  jiraKey: string,
  summary: string,
): Promise<void> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");

    const { rows: jiraRows } = await client.query<{ id: string }>(
      `INSERT INTO nodes (source, external_id, type, label, properties)
       VALUES ('jira', $1, 'issue', $2, $3)
       ON CONFLICT (source, external_id)
       DO UPDATE SET label = EXCLUDED.label, updated_at = now()
       RETURNING id`,
      [jiraKey, summary, JSON.stringify({ key: jiraKey, auto_created: true })],
    );
    const jiraId = jiraRows[0]?.id;
    if (jiraId === undefined) {
      throw new Error(`jira node upsert returned no id for ${jiraKey}`);
    }

    const { rows: ghRows } = await client.query<{ id: string }>(
      `SELECT id FROM nodes WHERE source = 'github' AND external_id = $1`,
      [githubExternalId],
    );
    const githubId = ghRows[0]?.id;
    if (githubId === undefined) {
      throw new Error(`github issue node not found for ${githubExternalId}`);
    }

    await client.query(
      `INSERT INTO edges (from_id, to_id, type)
       VALUES ($1, $2, 'triggered')
       ON CONFLICT (from_id, to_id, type) DO NOTHING`,
      [githubId, jiraId],
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
