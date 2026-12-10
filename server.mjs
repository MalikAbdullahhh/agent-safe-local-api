// A local HTTP API that AI agents (through MCP), scripts and plugins can call, with the guards a desktop app needs.
// No dependencies. Each guard is numbered to match the checklist in README.md, and test/local-api.test.mjs proves each one.
import { createServer } from 'node:http'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { writeFileSync, chmodSync } from 'node:fs'

export const newToken = () => 'lk_' + randomBytes(24).toString('base64url') // 192 random bits

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])
const MAX_BODY = 1_000_000

/**
 * @param {object} o
 * @param {Record<string, {scope: 'read'|'act', name: string}>} o.keys   token → key. One key per tool; the secret is shown once.
 * @param {Record<string, {scope: 'read'|'act', run: (params: any) => any}>} o.actions  the allow-list. Anything not here can't be called.
 * @param {number} [o.perMinute]  requests per key per minute
 */
export function createLocalApi({ keys, actions, perMinute = 120 }) {
  const tokens = Object.keys(keys)
  const buckets = new Map() // key name → { n, reset }

  // 3. constant-time token check, so response timing doesn't leak how much of a guess was right
  const findKey = (given) => {
    const g = Buffer.from(given)
    for (const t of tokens) { const b = Buffer.from(t); if (b.length === g.length && timingSafeEqual(b, g)) return keys[t] }
    return null
  }
  // 6. a rate limit per key, so one runaway agent can't starve the others
  const limited = (name) => {
    const now = Date.now(), b = buckets.get(name) ?? { n: 0, reset: now + 60_000 }
    if (b.reset < now) { b.n = 0; b.reset = now + 60_000 }
    b.n++; buckets.set(name, b)
    return b.n > perMinute
  }
  const send = (res, status, body, extra = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra })
    res.end(JSON.stringify(body))
  }

  const server = createServer(async (req, res) => {
    // 2. DNS-rebinding guard: a page on evil.example that re-points its domain to 127.0.0.1 still sends Host: evil.example
    const host = (req.headers.host ?? '').replace(/:\d+$/, '')
    if (!LOOPBACK.has(host)) return send(res, 403, { error: 'Forbidden host' })
    // 2b. browsers add Origin to cross-site requests; scripts, CLIs and MCP bridges don't. No web page gets in.
    if (req.headers.origin) return send(res, 403, { error: 'Browser requests are not accepted' })

    // 3. the token only in the Authorization header: never in the URL, where it ends up in logs and shell history
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.searchParams.has('token')) return send(res, 401, { error: 'Send the token in the Authorization header, not the URL' })
    const auth = req.headers.authorization ?? ''
    const key = auth.startsWith('Bearer ') ? findKey(auth.slice(7)) : null
    if (!key) return send(res, 401, { error: 'Missing or wrong token' })
    if (limited(key.name)) return send(res, 429, { error: 'Too many requests for this key' })

    const name = url.pathname.replace(/^\/v1\/?/, '')
    // 5. the allow-list: unknown actions are refused, and there are no delete or change-path actions in it
    const action = Object.hasOwn(actions, name) ? actions[name] : null
    if (!action) return send(res, 404, { error: `No action called ${name || '(empty)'}` })
    // 4. scoped keys: a read-only key can't run an action that changes anything
    if (action.scope === 'act' && key.scope !== 'act') return send(res, 403, { error: 'This key can only read' })

    // 6b. a body cap
    let body = {}
    if (req.method === 'POST') {
      const chunks = []; let n = 0
      for await (const c of req) { n += c.length; if (n > MAX_BODY) { send(res, 413, { error: 'Body too large' }, { connection: 'close' }); return req.destroy() } chunks.push(c) }
      try { body = n ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {} } catch { return send(res, 400, { error: 'Body must be JSON' }) }
    }
    try { send(res, 200, { result: await action.run(body) }) } catch (e) { send(res, 400, { error: 'Action failed' }) } // 8. no stack traces or paths
  })

  return {
    server,
    // 1. listen on loopback only: other machines on the Wi-Fi can't even connect
    listen: (port = 0) => new Promise((r) => server.listen(port, '127.0.0.1', () => r(server.address().port))),
    close: () => new Promise((r) => server.close(() => r()))
  }
}

// 7. the connection file the MCP bridge reads, readable only by you, so the token never goes into an agent's config
export function writeConnectionFile(file, url, token) {
  writeFileSync(file, JSON.stringify({ url, token }), { mode: 0o600 })
  chmodSync(file, 0o600)
}

// 9. webhooks are signed with a secret the user sets. No default secret: an unsigned-looking default is worse than none
export function signWebhook(secret, body) {
  if (!secret || secret.length < 16) throw new Error('A webhook needs its own secret of 16+ characters')
  return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex')
}
export function verifyWebhook(secret, body, signature) {
  const want = Buffer.from(signWebhook(secret, body)), got = Buffer.from(String(signature))
  return want.length === got.length && timingSafeEqual(want, got)
}
