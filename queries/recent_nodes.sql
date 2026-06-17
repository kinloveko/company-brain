-- Dashboard panel 2: most recently ingested nodes across all sources, newest first.
-- Params (positional): row limit.
SELECT id, source, type, label, created_at
FROM nodes
ORDER BY created_at DESC
LIMIT %s;
