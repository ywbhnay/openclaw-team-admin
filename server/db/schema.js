export const NODES_TABLE = `
  CREATE TABLE IF NOT EXISTS nodes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    ws_url TEXT NOT NULL UNIQUE,
    auth_token TEXT,
    auth_password TEXT,
    disable_device_pairing INTEGER DEFAULT 0,
    allow_insecure_tls INTEGER DEFAULT 0,
    tags TEXT DEFAULT '[]',
    status TEXT DEFAULT 'offline',
    last_error TEXT,
    last_seen INTEGER,
    created_at INTEGER DEFAULT (strftime('%s','now')*1000),
    updated_at INTEGER DEFAULT (strftime('%s','now')*1000)
  )
`

export function initSchema(db) {
  db.pragma('journal_mode = WAL')
  db.pragma('busy_timeout = 5000')
  db.pragma('foreign_keys = ON')
  db.exec(NODES_TABLE)
  console.log('[Schema] Database schema initialized')
}
