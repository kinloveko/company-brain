-- voyage-3 outputs 1024-dim vectors; the initial schema assumed 1536 (voyage-large-2).
-- Backfill had not run in any environment, so the column contains only NULLs.
ALTER TABLE nodes ALTER COLUMN embedding TYPE vector(1024);
