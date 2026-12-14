-- The factory database's mirror.
--
-- `data/factory.db` in the AI Video Factory repo is the authority; these
-- tables are the copy the website reads (services/data-api/factory.mjs).
-- The column names match the source schema, so a recipe from
-- docs/factory-db-reference.md reads the same way here.
--
-- The mirror holds a snapshot, not a live view: an import replaces the
-- tables it carries and records when it landed in factory_mirror.

CREATE TABLE IF NOT EXISTS factory_ideas (
  id TEXT PRIMARY KEY,
  ordinal INTEGER,
  topic TEXT,
  status TEXT,
  project TEXT,
  source TEXT,
  created TEXT,
  judge_score INTEGER,
  judge_rank INTEGER,
  judge_eligible INTEGER,
  judged_at TEXT,
  -- The entry's full JSON: the authoritative copy of the idea.
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS factory_ideas_ordinal ON factory_ideas(ordinal);
CREATE INDEX IF NOT EXISTS factory_ideas_status ON factory_ideas(status);

CREATE TABLE IF NOT EXISTS factory_links (
  idea_id TEXT NOT NULL,
  lane TEXT NOT NULL,
  url TEXT NOT NULL,
  -- The platform's own video id: the key that joins an idea to a row in
  -- the source `videos` table. NULL when the link carries no id.
  platform TEXT,
  video_id TEXT,
  PRIMARY KEY (idea_id, lane)
);

-- What the last import wrote: the source schema version it was written
-- by, when it landed, and how many rows each table carries. One row.
CREATE TABLE IF NOT EXISTS factory_mirror (
  id INTEGER PRIMARY KEY,
  schema_version INTEGER NOT NULL,
  imported_at TEXT NOT NULL,
  counts TEXT NOT NULL
);
