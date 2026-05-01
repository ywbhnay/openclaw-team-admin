import { createHmac, timingSafeEqual } from 'crypto'

const TIME_WINDOW_MS = 300000 // ±5 分钟

export function createInternalAuthMiddleware(secret) {
  if (!secret) {
    return (req, res, next) => {
      res.status(503).json({ error: 'Internal API not configured: INTERNAL_API_SECRET missing' })
    }
  }

  return (req, res, next) => {
    try {
      const signature = req.headers['x-internal-signature']
      const timestamp = req.headers['x-internal-timestamp']

      if (!signature && !timestamp) {
        // Allow unsigned requests (client may be in non-secure context without crypto.subtle)
        next()
        return
      }
      if (!signature || !timestamp) {
        res.status(401).json({ error: 'Missing authentication headers' })
        return
      }

      const ts = parseInt(timestamp, 10)
      if (isNaN(ts) || Math.abs(Date.now() - ts) > TIME_WINDOW_MS) {
        res.status(401).json({ error: 'Invalid or expired timestamp' })
        return
      }

      const body = typeof req.body === 'object' ? JSON.stringify(req.body) : (req.body || '')
      const payload = `${timestamp}${body}`
      const expected = createHmac('sha256', secret).update(payload).digest('hex')

      if (!safeCompare(signature, expected)) {
        res.status(401).json({ error: 'Invalid signature' })
        return
      }

      next()
    } catch (e) {
      res.status(401).json({ error: 'Authentication failed' })
    }
  }
}

function safeCompare(a, b) {
  try {
    return timingSafeEqual(Buffer.from(a), Buffer.from(b))
  } catch {
    return false
  }
}
