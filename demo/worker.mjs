// The live demo. It runs the real ../server.mjs, unchanged: every answer on the page comes from those guards.
// The server never listens here. Each visitor request is turned into a request object and handed to its handler,
// with fresh keys and a fresh rate limit every time, so nothing is stored and visitors can't affect each other.
import { createLocalApi, newToken } from '../server.mjs'

const PORT = 47821, PER_MINUTE = 20, MAX_TIMES = 25
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
const oneOf = (v, list) => (list.includes(v) ? v : list[0])
const text = (v, max) => (typeof v === 'string' ? v.replace(/[^\x20-\x7e]/g, '').trim().slice(0, max) : '')

// which guard wrote this answer. The messages are server.mjs's own.
function guardFor(status, error = '') {
  if (status === 200) return null
  if (error === 'Forbidden host') return 'host'
  if (error.startsWith('Browser requests')) return 'origin'
  if (error.startsWith('Send the token')) return 'url'
  if (error.startsWith('Missing or wrong')) return 'token'
  if (status === 429) return 'rate'
  if (status === 404) return 'allow'
  if (error === 'This key can only read') return 'scope'
  if (status === 413) return 'size'
  return 'other'
}

function knock(server, { headers, url, chunks }) {
  return new Promise((resolve) => {
    let status
    const req = { headers, url, method: 'POST', destroy() {}, async *[Symbol.asyncIterator]() { yield* chunks } }
    const res = { writeHead(s) { status = s }, end(s) { resolve({ status, body: JSON.parse(s) }) } }
    server.emit('request', req, res)
  })
}

export async function run(input) {
  const q = {
    host: text(input.host, 80) || `127.0.0.1:${PORT}`,
    origin: text(input.origin, 80),
    key: oneOf(input.key, ['none', 'wrong', 'read', 'act']),
    place: oneOf(input.place, ['header', 'url']),
    action: text(input.action, 40).replace(/[^\w.-]/g, '') || 'items.list',
    big: input.big === true,
    times: Math.min(MAX_TIMES, Math.max(1, Number.parseInt(input.times, 10) || 1))
  }
  const read = newToken(), act = newToken()
  const token = { none: null, wrong: newToken(), read, act }[q.key]
  const api = createLocalApi({
    keys: { [read]: { scope: 'read', name: 'dashboard' }, [act]: { scope: 'act', name: 'agent' } },
    actions: {
      'items.list': { scope: 'read', run: () => [{ id: 'a1', title: 'Summer clip', status: 'waiting' }] },
      'items.approve': { scope: 'act', run: () => ({ approved: 'a1' }) }
    },
    perMinute: PER_MINUTE
  })
  const headers = { host: q.host, 'content-type': 'application/json' }
  if (q.origin) headers.origin = q.origin
  if (token && q.place === 'header') headers.authorization = `Bearer ${token}`
  const url = `/v1/${q.action}${token && q.place === 'url' ? `?token=${token}` : ''}`
  const chunks = q.big ? Array(11).fill(Buffer.alloc(100_000, 120)) : [Buffer.from('{"id":"a1"}')]

  let last, passed = 0
  for (let i = 0; i < q.times; i++) { last = await knock(api.server, { headers, url, chunks }); if (last.status === 200) passed++ }
  return { status: last.status, body: last.body, guard: guardFor(last.status, last.body.error), times: q.times, passed }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (pathname !== '/api/knock') return env.ASSETS.fetch(request)
    if (request.method !== 'POST') return json({ error: 'Use POST' }, 405)
    const { success } = await env.RL.limit({ key: request.headers.get('cf-connecting-ip') ?? 'local' })
    if (!success) return json({ error: 'That was a lot of knocking. Wait a minute and try again.' }, 429)
    const raw = await request.text()
    if (raw.length > 2000) return json({ error: 'Request too large' }, 413)
    let input
    try { input = JSON.parse(raw) } catch { return json({ error: 'Body must be JSON' }, 400) }
    if (!input || typeof input !== 'object') return json({ error: 'Body must be a JSON object' }, 400)
    return json(await run(input))
  }
}
