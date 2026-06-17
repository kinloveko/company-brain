-- Dashboard panel 1: count of nodes grouped by type, most common first.
SELECT type, count(*) AS count
FROM nodes
GROUP BY type
ORDER BY count DESC, type;
