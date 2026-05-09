import EventEmitter from 'events'
import { NodeConnection } from './node-connection.js'

export class ConnectionManager extends EventEmitter {
  constructor({ resolver, logLevel = 'INFO' }) {
    super()
    this.resolver = resolver
    this.logLevel = logLevel
    this.isDebug = logLevel === 'DEBUG'
    this.connections = new Map()
    this.statusMap = new Map()
    this._shutdown = false
  }

  debug(...args) {
    if (this.isDebug) console.log('[ConnMgr]', ...args)
  }

  async initialize() {
    if (this._shutdown) return
    const nodes = this.resolver.resolveAll()
    console.log(`[ConnMgr] Initializing ${nodes.length} node(s)`)
    for (const nodeConfig of nodes) {
      try {
        await this._connectNode(nodeConfig)
      } catch (e) {
        console.error(`[ConnMgr] Failed to connect node ${nodeConfig.id}:`, e.message)
      }
    }
  }

  _connectNode(nodeConfig) {
    const conn = new NodeConnection(nodeConfig, this.logLevel)
    const nodeId = nodeConfig.id

    this._bindConnectionEvents(conn, nodeId)
    this.connections.set(nodeId, conn)
    this.statusMap.set(nodeId, { status: 'connecting', lastError: null, lastSeen: null, connectingSince: Date.now(), connectedSince: null, reconnectAttempts: 0 })

    conn.connect()
    return conn
  }

  _bindConnectionEvents(conn, nodeId) {
    conn.on('stateChange', (state) => {
      const entry = this.statusMap.get(nodeId) || {}
      entry.status = state
      if (state === 'connecting') {
        entry.connectingSince = Date.now()
      }
      entry.reconnectAttempts = conn.reconnectAttempts
      this.statusMap.set(nodeId, entry)
      this.resolver.updateStatus(nodeId, state === 'connected' ? 'online' : state, null)
      this.emit('node:stateChange', nodeId, state)
    })

    conn.on('connected', (payload) => {
      const scopes = payload?.auth?.scopes || payload?.scopes || []
      const role = payload?.auth?.role || payload?.role || 'unknown'
      console.log(`[ConnMgr] Node ${nodeId} connected. role=${role}, scopes=${JSON.stringify(scopes)}`)
      const entry = this.statusMap.get(nodeId) || {}
      entry.status = 'connected'
      entry.lastError = null
      entry.lastSeen = Date.now()
      if (!entry.connectedSince) entry.connectedSince = Date.now()
      entry.reconnectAttempts = conn.reconnectAttempts
      // Extract node process start time from connect payload
      if (payload && payload.startTime) {
        entry.nodeStartTime = payload.startTime
      }
      if (payload && payload.version) {
        entry.nodeVersion = payload.version
      }
      this.statusMap.set(nodeId, entry)
      this.resolver.updateStatus(nodeId, 'online', null)
    })

    conn.on('disconnected', () => {
      const entry = this.statusMap.get(nodeId) || {}
      entry.status = 'disconnected'
      entry.reconnectAttempts = conn.reconnectAttempts
      this.statusMap.set(nodeId, entry)
      this.resolver.updateStatus(nodeId, 'offline', null)
    })

    conn.on('error', (err) => {
      const entry = this.statusMap.get(nodeId) || {}
      entry.lastError = err.message
      entry.reconnectAttempts = conn.reconnectAttempts
      this.statusMap.set(nodeId, entry)
      this.resolver.updateStatus(nodeId, 'error', err.message)
    })

    conn.on('event', (event, payload) => {
      this.emit('node:event', nodeId, event, payload)
    })
  }

  async addNode(nodeConfig) {
    if (this.connections.has(nodeConfig.id)) {
      throw new Error(`Node ${nodeConfig.id} already exists`)
    }
    this.resolver.save(nodeConfig)
    const conn = this._connectNode(nodeConfig)
    return conn.getStatus()
  }

  async removeNode(nodeId) {
    const conn = this.connections.get(nodeId)
    if (conn) {
      conn.disconnect()
      this.connections.delete(nodeId)
    }
    this.statusMap.delete(nodeId)
    this.resolver.delete(nodeId)
  }

  async updateNode(nodeId, updates) {
    this.resolver.update(nodeId, updates)

    const conn = this.connections.get(nodeId)
    const affectsConnection = ['ws_url', 'auth_token', 'auth_password', 'disable_device_pairing', 'allow_insecure_tls']
    const needsReconnect = affectsConnection.some((k) => k in updates)

    if (conn && needsReconnect) {
      conn.disconnect()
      this.connections.delete(nodeId)
      const updated = this.resolver.resolve(nodeId)
      if (updated) {
        this._connectNode(updated)
      }
    }

    return this.getNodeStatus(nodeId)
  }

  async callRPC(nodeId, method, params, options = {}) {
    const conn = this.connections.get(nodeId)
    if (!conn) {
      throw new Error(`Node ${nodeId} not connected`)
    }
    return conn.call(method, params, options.timeout)
  }

  getNodeStatus(nodeId) {
    const conn = this.connections.get(nodeId)
    const status = this.statusMap.get(nodeId) || { status: 'unknown', lastError: null, lastSeen: null, connectingSince: null, reconnectAttempts: 0 }
    if (conn) {
      status.connected = conn.isConnected
      status.reconnectAttempts = conn.reconnectAttempts
      status.connectingSince = conn.connectingSince
    }
    return { nodeId, ...status }
  }

  getAllStatus() {
    const result = []
    const allNodes = this.resolver.resolveAll()
    for (const node of allNodes) {
      if (this.connections.has(node.id)) {
        const status = this.getNodeStatus(node.id)
        result.push({
          nodeId: node.id,
          name: node.name,
          ws_url: node.ws_url,
          tags: node.tags,
          connectedSince: status.connectedSince || null,
          nodeStartTime: status.nodeStartTime || null,
          nodeVersion: status.nodeVersion || null,
          ...status,
        })
      } else {
        result.push({
          nodeId: node.id,
          name: node.name,
          ws_url: node.ws_url,
          tags: node.tags,
          status: 'disconnected',
          lastError: null,
          lastSeen: node.last_seen,
          connectingSince: null,
          connectedSince: null,
          reconnectAttempts: 0,
          connected: false,
        })
      }
    }
    return result
  }

  async shutdown() {
    this._shutdown = true
    console.log(`[ConnMgr] Shutting down ${this.connections.size} connection(s)...`)
    for (const [nodeId, conn] of this.connections) {
      conn.disconnect()
    }
    this.connections.clear()
    this.statusMap.clear()
    console.log('[ConnMgr] Shutdown complete')
  }
}
