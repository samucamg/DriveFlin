CREATE TABLE IF NOT EXISTS SyncJobs (
  JobKey TEXT PRIMARY KEY,
  Status TEXT NOT NULL DEFAULT 'running',
  UpdatedAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS SyncQueue (
  JobKey TEXT NOT NULL,
  FolderId TEXT NOT NULL,
  Status TEXT NOT NULL DEFAULT 'pending',
  UpdatedAt INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (JobKey, FolderId)
);

CREATE INDEX IF NOT EXISTS idx_sync_queue_pending ON SyncQueue (JobKey, Status, UpdatedAt);
