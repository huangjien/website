-- Track the last write time per file so consumers can sort newest-first.
ALTER TABLE files ADD COLUMN updated_at INTEGER;

-- Backfill existing rows to the migration moment.
UPDATE files SET updated_at = CAST(strftime('%s', 'now') AS INTEGER);
