-- Dashboard panel 1: count of nodes grouped by source system, most common first.
SELECT source, count(*) AS count
FROM nodes
GROUP BY source
ORDER BY count DESC, source;
