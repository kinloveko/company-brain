ALTER TABLE edges DROP COLUMN id;
ALTER TABLE edges RENAME COLUMN relation TO type;
ALTER TABLE edges ADD PRIMARY KEY (from_id, to_id, type);
DROP INDEX edges_from_id_relation_idx;
DROP INDEX edges_to_id_relation_idx;
CREATE INDEX edges_to_id_type_idx ON edges (to_id, type);
