-- Cloudflare D1 schema for FocusTray multi-device sync (Win11 / Android / iPhone)
CREATE TABLE IF NOT EXISTS todos (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'local',
  title TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  pomodoros_done INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_todos_updated_at ON todos(updated_at);
