-- The wst novel corpus's mirror, with semantic search.
--
-- `~/workspace/wst/novel_harness` snapshots the corpus as a read-only
-- SQLite database; these tables are the copy the worker searches
-- (services/data-api/corpus.mjs). Each row stores the sha256 of the
-- text its embedding was built from in `content_sha`: a row whose sha
-- did not change between imports is not re-embedded, and `embedded_at`
-- records when its vector last landed in Vectorize.

CREATE TABLE IF NOT EXISTS corpus_character_templates (
  id TEXT PRIMARY KEY,
  idx INTEGER,
  title TEXT,
  character_summaries TEXT,
  character_synopses TEXT,
  language_code TEXT,
  source TEXT,
  updated_at TEXT,
  -- The sha256 of the row's embedding text: a changed sha triggers a
  -- re-embed on the next import. Rows come from the wst/novel_harness
  -- snapshot (read-only corpus source).
  content_sha TEXT NOT NULL,
  embedded_at TEXT
);

CREATE TABLE IF NOT EXISTS corpus_writing_patterns (
  id TEXT PRIMARY KEY,
  title TEXT,
  description TEXT,
  content TEXT,
  usage_rules TEXT,
  language TEXT,
  source TEXT,
  created_at TEXT,
  -- The sha256 of the row's embedding text: a changed sha triggers a
  -- re-embed on the next import. Rows come from the wst/novel_harness
  -- snapshot (read-only corpus source).
  content_sha TEXT NOT NULL,
  embedded_at TEXT
);

CREATE TABLE IF NOT EXISTS corpus_story_lines (
  id TEXT PRIMARY KEY,
  title TEXT,
  description TEXT,
  content TEXT,
  usage_rules TEXT,
  language TEXT,
  source TEXT,
  created_at TEXT,
  -- The sha256 of the row's embedding text: a changed sha triggers a
  -- re-embed on the next import. Rows come from the wst/novel_harness
  -- snapshot (read-only corpus source).
  content_sha TEXT NOT NULL,
  embedded_at TEXT
);

CREATE TABLE IF NOT EXISTS corpus_scene_templates (
  id TEXT PRIMARY KEY,
  idx INTEGER,
  title TEXT,
  scene_summaries TEXT,
  scene_synopses TEXT,
  language_code TEXT,
  source TEXT,
  updated_at TEXT,
  -- The sha256 of the row's embedding text: a changed sha triggers a
  -- re-embed on the next import. Rows come from the wst/novel_harness
  -- snapshot (read-only corpus source).
  content_sha TEXT NOT NULL,
  embedded_at TEXT
);

CREATE TABLE IF NOT EXISTS corpus_prompts (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  prompt_key TEXT,
  language TEXT,
  content TEXT,
  is_public INTEGER,
  created_at TEXT,
  updated_at TEXT,
  source TEXT,
  -- The sha256 of the row's embedding text: a changed sha triggers a
  -- re-embed on the next import. Rows come from the wst/novel_harness
  -- snapshot (read-only corpus source).
  content_sha TEXT NOT NULL,
  embedded_at TEXT
);

-- What the last import wrote: when it landed, how many rows each table
-- carries, and how many rows were (re-)embedded per table. One row.
CREATE TABLE IF NOT EXISTS corpus_mirror (
  id INTEGER PRIMARY KEY,
  schema_version INTEGER NOT NULL,
  imported_at TEXT NOT NULL,
  counts TEXT NOT NULL,
  embedded TEXT NOT NULL
);
