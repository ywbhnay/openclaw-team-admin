import { encrypt, decrypt } from './db/crypto.js'

export class NodeResolver {
  constructor(db) {
    this.db = db
  }

  _mapRow(row) {
    if (!row) return null
    return {
      id: row.id,
      name: row.name,
      ws_url: row.ws_url,
      auth_token: row.auth_token ? decrypt(row.auth_token) : null,
      auth_password: row.auth_password ? decrypt(row.auth_password) : null,
      disable_device_pairing: !!row.disable_device_pairing,
      allow_insecure_tls: !!row.allow_insecure_tls,
      tags: safeParseJSON(row.tags, []),
      status: row.status || 'offline',
      last_error: row.last_error || null,
      last_seen: row.last_seen || null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }
  }

  resolve(nodeId) {
    const row = this.db.prepare('SELECT * FROM nodes WHERE id = ?').get(nodeId)
    return this._mapRow(row)
  }

  resolveAll() {
    const rows = this.db.prepare('SELECT * FROM nodes ORDER BY name ASC').all()
    return rows.map((row) => this._mapRow(row)).filter(Boolean)
  }

  save(nodeConfig) {
    const id = nodeConfig.id
    const stmt = this.db.prepare(`
      INSERT INTO nodes (id, name, ws_url, auth_token, auth_password, disable_device_pairing, allow_insecure_tls, tags)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        ws_url = excluded.ws_url,
        auth_token = excluded.auth_token,
        auth_password = excluded.auth_password,
        disable_device_pairing = excluded.disable_device_pairing,
        allow_insecure_tls = excluded.allow_insecure_tls,
        tags = excluded.tags,
        updated_at = (strftime('%s','now')*1000)
    `)
    stmt.run(
      id,
      nodeConfig.name,
      nodeConfig.ws_url,
      nodeConfig.auth_token ? encrypt(nodeConfig.auth_token) : null,
      nodeConfig.auth_password ? encrypt(nodeConfig.auth_password) : null,
      nodeConfig.disable_device_pairing ? 1 : 0,
      nodeConfig.allow_insecure_tls ? 1 : 0,
      JSON.stringify(nodeConfig.tags || [])
    )
    return this.resolve(id)
  }

  update(nodeId, updates) {
    const allowed = [
      'name', 'ws_url', 'auth_token', 'auth_password',
      'disable_device_pairing', 'allow_insecure_tls', 'tags',
    ]
    const sets = []
    const params = []
    for (const key of allowed) {
      if (key in updates) {
        if (key === 'auth_token' || key === 'auth_password') {
          sets.push(`${key} = ?`)
          params.push(updates[key] ? encrypt(updates[key]) : null)
        } else if (key === 'tags') {
          sets.push(`${key} = ?`)
          params.push(JSON.stringify(updates[key]))
        } else {
          sets.push(`${key} = ?`)
          params.push(updates[key])
        }
      }
    }
    if (sets.length === 0) return this.resolve(nodeId)
    sets.push("updated_at = (strftime('%s','now')*1000)")
    params.push(nodeId)
    this.db.prepare(`UPDATE nodes SET ${sets.join(', ')} WHERE id = ?`).run(...params)
    return this.resolve(nodeId)
  }

  delete(nodeId) {
    this.db.prepare('DELETE FROM nodes WHERE id = ?').run(nodeId)
  }

  updateStatus(nodeId, status, lastError) {
    const stmt = this.db.prepare(`
      UPDATE nodes SET status = ?, last_error = ?, last_seen = (strftime('%s','now')*1000), updated_at = (strftime('%s','now')*1000)
      WHERE id = ?
    `)
    stmt.run(status, lastError || null, nodeId)
  }
}

function safeParseJSON(str, fallback) {
  if (!str) return fallback
  try {
    return JSON.parse(str)
  } catch {
    return fallback
  }
}
