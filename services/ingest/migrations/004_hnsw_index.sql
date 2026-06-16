-- HNSW index for approximate nearest-neighbour search on node embeddings.
-- m=16, ef_construction=128 are pgvector defaults; sufficient for <= 1M rows.
-- Cosine ops match the <=> operator used in brain-ai search queries.
CREATE INDEX IF NOT EXISTS nodes_embedding_hnsw
    ON nodes USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 128);
