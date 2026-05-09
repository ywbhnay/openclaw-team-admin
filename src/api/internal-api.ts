async function hmacSha256(secret: string, data: string): Promise<string> {
  if (!crypto.subtle) {
    return ''
  }
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' },
    false, ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data))
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

const secret = import.meta.env.VITE_INTERNAL_API_SECRET || ''

async function request(method: string, path: string, body?: unknown): Promise<any> {
  const ts = Date.now()
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }

  if (secret && crypto.subtle) {
    const sig = await hmacSha256(secret, String(ts) + (body ? JSON.stringify(body) : ''))
    if (sig) {
      headers['x-internal-signature'] = sig
      headers['x-internal-timestamp'] = String(ts)
    }
  }

  let res: Response
  try {
    res = await fetch(`/api/internal${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  } catch (e) {
    throw new Error('网络连接失败，请检查后台服务是否运行')
  }

  if (!res.ok) {
    let msg = ''
    try {
      const err = await res.json()
      msg = err.error || err.message || ''
    } catch {}
    throw new Error(msg || `请求失败 (HTTP ${res.status})`)
  }

  try {
    return await res.json()
  } catch {
    throw new Error('服务器返回了无效的响应数据')
  }
}

export const internalApi = {
  async listNodes() { return request('GET', '/nodes') },
  async listNodesMetrics() { return request('GET', '/nodes/metrics') },
  async addNode(config: unknown) { return request('POST', '/nodes', config) },
  async updateNode(id: string, updates: unknown) { return request('PUT', `/nodes/${id}`, updates) },
  async deleteNode(id: string) { return request('DELETE', `/nodes/${id}`) },
  async getNodeStatus(id: string) { return request('GET', `/nodes/${id}/status`) },
  async dispatch(nodeId: string, method: string, params?: unknown, options?: unknown) { return request('POST', '/dispatch', { nodeId, method, params, options }) },
}
