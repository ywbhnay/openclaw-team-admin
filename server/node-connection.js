import WebSocket from 'ws'
import { randomUUID, createHash, generateKeyPairSync, sign } from 'crypto'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import EventEmitter from 'events'

const APP_VERSION = '1.0.2'

export class NodeConnection extends EventEmitter {
  constructor(nodeConfig, logLevel = 'INFO') {
    super()
    this.nodeId = nodeConfig.id
    this.config = nodeConfig
    this.logLevel = logLevel
    this.isDebug = logLevel === 'DEBUG'

    this.ws = null
    this.isConnected = false
    this.pendingCalls = new Map()
    this.connectId = null
    this.nonce = null
    this.connectSent = false
    this.reconnectTimer = null
    this.heartbeatTimer = null
    this.deviceIdentity = null
    this.reconnectAttempts = 0
    this.connectingSince = null
    this._shutdown = false
  }

  debug(...args) {
    if (this.isDebug) console.log(`[NodeConn:${this.nodeId}]`, ...args)
  }

  async connect() {
    if (this._shutdown) return

    if (this.ws) {
      this.ws.close()
      this.ws = null
    }

    const url = this.config.ws_url
    const authParam = this.config.auth_token || this.config.auth_password || ''
    const wsUrl = authParam ? `${url}?auth=${authParam}` : url

    this.debug('Connecting to:', url)

    try {
      this.ws = new WebSocket(wsUrl)

      this.ws.on('open', () => {
        this.debug('WebSocket opened')
        this.connectId = `connect-${Date.now()}`
        this.nonce = null
        this.connectSent = false
        this.connectingSince = Date.now()
        this.emit('stateChange', 'connecting')

        setTimeout(() => {
          if (!this.connectSent) {
            this.sendConnect()
          }
        }, 500)
      })

      this.ws.on('message', (data) => {
        this.handleMessage(data)
      })

      this.ws.on('close', (code, reason) => {
        this.debug('WebSocket closed:', { code, reason: reason.toString() })
        this.handleDisconnect(code, reason.toString())
      })

      this.ws.on('error', (err) => {
        console.error(`[NodeConn:${this.nodeId}] WebSocket error:`, err.message)
        this.emit('error', err)
      })
    } catch (err) {
      console.error(`[NodeConn:${this.nodeId}] Connection failed:`, err.message)
      this.emit('error', err)
      this.scheduleReconnect()
    }
  }

  async sendConnect() {
    if (this.connectSent || !this.ws || this.ws.readyState !== WebSocket.OPEN) return
    this.connectSent = true

    const connectParams = await this.buildConnectParams()

    const frame = {
      type: 'req',
      id: this.connectId,
      method: 'connect',
      params: connectParams,
    }

    this.ws.send(JSON.stringify(frame))
  }

  async buildConnectParams() {
    const params = {
      minProtocol: 3,
      maxProtocol: 3,
      client: {
        id: 'cli',
        displayName: 'OpenClaw Team Admin',
        version: APP_VERSION,
        platform: process.platform,
        mode: 'cli',
      },
      role: 'operator',
      scopes: ['operator.read', 'operator.write', 'operator.admin'],
      caps: ['tool-events'],
      commands: [],
      permissions: {},
      auth: {
        token: this.config.auth_token || '',
        password: this.config.auth_password || '',
      },
      locale: 'zh-CN',
      userAgent: `OpenClaw-Team-Admin/${APP_VERSION}`,
    }

    // Only include device identity when we have a nonce (challenge-response).
    // Sending a signed device identity on the first connect triggers NOT_PAIRED
    // instead of a challenge. Without device identity, the gateway challenges us,
    // then we re-send with signed nonce for auto-approval.
    console.log(`[NodeConn:${this.nodeId}] buildConnectParams: nonce=${this.nonce ? 'SET' : 'NULL'}, hasDeviceIdentity=${!!this.deviceIdentity}`)
    if (this.nonce) {
      try {
        if (!this.deviceIdentity) {
          this.deviceIdentity = this.generateDeviceIdentity()
        }

        const signedAtMs = Date.now()
        const payload = this.buildDeviceAuthPayload({
          deviceId: this.deviceIdentity.deviceId,
          clientId: params.client.id,
          clientMode: params.client.mode,
          role: params.role,
          scopes: params.scopes,
          signedAtMs,
          token: params.auth.token ?? null,
          nonce: this.nonce,
        })

        const signature = this.signDevicePayload(
          this.deviceIdentity.privateKey,
          payload
        )

        params.device = {
          id: this.deviceIdentity.deviceId,
          publicKey: this.deviceIdentity.publicKey,
          signature,
          signedAt: signedAtMs,
          nonce: this.nonce,
        }
      } catch (e) {
        console.error(`[NodeConn:${this.nodeId}] Device identity signing failed:`, e.message)
      }
    }

    return params
  }

  generateDeviceIdentity() {
    const identity = this.loadDeviceIdentity()
    if (identity) return identity

    const { publicKey, privateKey } = this.generateEd25519KeyPair()
    const publicKeyRaw = Buffer.from(publicKey, 'base64')
    const deviceId = this.bytesToHex(createHash('sha256').update(publicKeyRaw).digest())
    const deviceIdentity = { deviceId, publicKey, privateKey }
    this.saveDeviceIdentity(deviceIdentity)
    return deviceIdentity
  }

  deviceIdentityPath() {
    const dir = join(process.cwd(), 'data')
    return join(dir, `device-identity-${this.nodeId}.json`)
  }

  loadDeviceIdentity() {
    try {
      const path = this.deviceIdentityPath()
      if (existsSync(path)) {
        const raw = readFileSync(path, 'utf-8')
        const parsed = JSON.parse(raw)
        if (parsed.deviceId && parsed.publicKey && parsed.privateKey) {
          this.debug('Loaded persisted device identity:', parsed.deviceId)
          return parsed
        }
      }
    } catch (e) {
      this.debug('Failed to load device identity:', e.message)
    }
    return null
  }

  saveDeviceIdentity(identity) {
    try {
      const dir = dirname(this.deviceIdentityPath())
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
      writeFileSync(this.deviceIdentityPath(), JSON.stringify(identity, null, 2))
      this.debug('Saved device identity:', identity.deviceId)
    } catch (e) {
      this.debug('Failed to save device identity:', e.message)
    }
  }

  generateEd25519KeyPair() {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const publicKeyRaw = publicKey.export({ type: 'spki', format: 'der' }).slice(-32)
    const privateKeyRaw = privateKey.export({ type: 'pkcs8', format: 'der' }).slice(-32)
    return {
      publicKey: this.base64UrlEncode(publicKeyRaw),
      privateKey: this.base64UrlEncode(privateKeyRaw),
    }
  }

  buildDeviceAuthPayload(params) {
    const version = params.nonce ? 'v2' : 'v1'
    const scopes = params.scopes.join(',')
    const token = params.token ?? ''
    const base = [
      version, params.deviceId, params.clientId, params.clientMode,
      params.role, scopes, String(params.signedAtMs), token,
    ]
    if (version === 'v2') base.push(params.nonce ?? '')
    return base.join('|')
  }

  signDevicePayload(privateKeyBase64Url, payload) {
    const privateKeyRaw = Buffer.from(
      privateKeyBase64Url.replace(/-/g, '+').replace(/_/g, '/'),
      'base64'
    )
    const data = Buffer.from(payload, 'utf-8')
    const signature = sign(null, data, {
      key: Buffer.concat([
        Buffer.from('302e020100300506032b657004220420', 'hex'),
        privateKeyRaw,
      ]),
      format: 'der',
      type: 'pkcs8',
    })
    return this.base64UrlEncode(signature.slice(-64))
  }

  base64UrlEncode(buffer) {
    return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
  }

  bytesToHex(bytes) {
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')
  }

  handleMessage(data) {
    try {
      const frame = JSON.parse(data.toString())

      if (frame.type === 'event') {
        if (frame.event === 'connect.challenge') {
          this.nonce = frame.payload?.nonce
          console.log(`[NodeConn:${this.nodeId}] Received connect.challenge nonce:`, this.nonce)
          if (this.nonce) {
            this.connectSent = false
            this.sendConnect()
          }
        } else {
          this.emit('event', frame.event, frame.payload)
        }
        return
      }

      if (frame.type === 'res') {
        if (frame.id === this.connectId) {
          this.handleConnectResponse(frame)
          return
        }

        const pending = this.pendingCalls.get(frame.id)
        if (pending) {
          this.pendingCalls.delete(frame.id)
          clearTimeout(pending.timer)
          if (frame.ok) {
            pending.resolve(frame.payload)
          } else {
            pending.reject(new Error(frame.error?.message || 'RPC call failed'))
          }
        }
      }
    } catch (e) {
      console.error(`[NodeConn:${this.nodeId}] Failed to handle message:`, e.message)
    }
  }

  handleConnectResponse(frame) {
    this.connectId = null

    if (frame.ok) {
      this.isConnected = true
      this.reconnectAttempts = 0
      this.connectingSince = null
      this.emit('stateChange', 'connected')
      this.emit('connected', frame.payload)
      this.startHeartbeat()
    } else {
      const error = frame.error?.message || 'Connection failed'
      console.error(`[NodeConn:${this.nodeId}] Connect failed:`, error)
      this.emit('error', new Error(error))
      this.emit('stateChange', 'failed')
      this.ws?.close()
    }
  }

  handleDisconnect(code, reason) {
    this.isConnected = false
    this.connectSent = false
    this.connectId = null
    this.connectingSince = null
    this.clearTimers()

    this.emit('stateChange', 'disconnected')
    this.emit('disconnected', code, reason)

    for (const [, pending] of this.pendingCalls) {
      pending.reject(new Error('Connection closed'))
    }
    this.pendingCalls.clear()

    if (!this._shutdown) {
      this.scheduleReconnect()
    }
  }

  scheduleReconnect() {
    if (this.reconnectTimer) return
    const delay = Math.min(3000 * Math.pow(2, this.reconnectAttempts), 60000)
    this.reconnectAttempts++
    this.debug(`Scheduling reconnect in ${delay}ms (attempt ${this.reconnectAttempts})`)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
    }, delay)
  }

  startHeartbeat() {
    this.heartbeatTimer = setInterval(() => {
      if (this.isConnected && this.ws?.readyState === WebSocket.OPEN) {
        this.call('health').catch(() => {})
      }
    }, 30000)
  }

  clearTimers() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  call(method, params, timeout = 160000) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('WebSocket not connected'))
        return
      }

      const id = `rpc-${randomUUID()}`
      const frame = { type: 'req', id, method, params }

      const timer = setTimeout(() => {
        this.pendingCalls.delete(id)
        reject(new Error(`RPC call "${method}" timed out`))
      }, timeout)

      this.pendingCalls.set(id, { resolve, reject, timer })
      this.ws.send(JSON.stringify(frame))
    })
  }

  getStatus() {
    return {
      nodeId: this.nodeId,
      connected: this.isConnected,
      reconnectAttempts: this.reconnectAttempts,
      connectingSince: this.connectingSince,
    }
  }

  disconnect() {
    this._shutdown = true
    this.clearTimers()
    if (this.ws) {
      this.ws.close()
      this.ws = null
    }
    this.isConnected = false
    this.emit('stateChange', 'disconnected')
    this.removeAllListeners()
  }
}
