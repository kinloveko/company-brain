-- Dashboard panel 4: nodes not updated within the staleness window, oldest first.
-- Params (positional): staleness window in days, then row limit.
SELECT id, source, type, label, updated_at
FROM nodes
WHERE updated_at < now() - make_interval(days => %s::int)
ORDER BY updated_at ASC
LIMIT %s;
