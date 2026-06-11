CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE nodes (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  source      text        NOT NULL,
  external_id text        NOT NULL,
  type        text        NOT NULL,
  label       text        NOT NULL,
  properties  jsonb       NOT NULL DEFAULT '{}',
  embedding   vector(1536),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE nodes
  ADD CONSTRAINT nodes_source_external_id_key UNIQUE (source, external_id);

CREATE INDEX nodes_source_type_idx ON nodes (source, type);

CREATE TABLE edges (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  from_id    uuid        NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  to_id      uuid        NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  relation   text        NOT NULL,
  properties jsonb       NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX edges_from_id_relation_idx ON edges (from_id, relation);
CREATE INDEX edges_to_id_relation_idx   ON edges (to_id,   relation);
