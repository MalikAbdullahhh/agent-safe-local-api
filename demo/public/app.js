const LOCAL = '127.0.0.1:47821'
const base = { host: LOCAL, origin: '', key: 'act', place: 'header', action: 'items.list', times: 1, big: false }
const PRESETS = [
  ['Your own dashboard', { key: 'read' }],
  ['Your AI agent', { action: 'items.approve' }],
  ['A web page you opened', { origin: 'https://evil.example', key: 'none' }],
  ['A web page with a stolen key', { origin: 'https://evil.example' }],
  ['DNS rebinding', { host: 'evil.example:47821', key: 'none' }],
  ['Someone guessing the key', { key: 'wrong' }],
  ['A key in the URL', { place: 'url' }],
  ['A read-only key that approves', { key: 'read', action: 'items.approve' }],
  ['An agent that deletes', { action: 'items.delete' }],
  ['A runaway agent', { times: 25 }],
  ['A huge upload', { action: 'items.approve', big: true }]
]
// in the order server.mjs checks them
const GUARDS = [
  ['host', 'No fake addresses', 'The Host header must be this computer.', 'The browser still sends the attacker\'s domain name as Host, even after that domain is pointed at your computer.'],
  ['origin', 'No browsers', 'Any request with an Origin header is refused.', 'Browsers add Origin to cross-site requests like this. Agents and scripts don\'t, so a web page is refused even with a good key.'],
  ['url', 'No keys in the URL', 'The key goes in the Authorization header.', 'URLs end up in logs, shell history and screenshots, so a key sent this way is refused even when it\'s correct.'],
  ['token', 'Name on the list', 'Every request needs a valid key.', 'No valid key, no entry. The check takes the same time however close the guess was.'],
  ['rate', 'No one hogs the bar', '20 requests a minute for each key.', 'The limit is per key, so one runaway agent can\'t lock out your other tools.'],
  ['allow', 'Staff only', 'Only listed actions exist. None of them delete.', 'This action isn\'t on the list, so there\'s nothing to run, whatever the key is allowed to do.'],
  ['scope', 'Wristbands', 'Keys are read-only or can act.', 'This key can look but not change anything.'],
  ['size', 'No big bags', 'Bodies over 1 MB are refused.', 'The server stops reading once the body passes 1 MB.']
]
const $ = (id) => document.getElementById(id)
const form = $('form'), f = form.elements, list = $('guards'), verdict = $('verdict')
const calm = matchMedia('(prefers-reduced-motion: reduce)')
let turn = 0

const el = (tag, textContent = '', className = '') => Object.assign(document.createElement(tag), { textContent, className })
const values = () => ({ host: f.host.value, origin: f.origin.value, key: f.key.value, place: f.place.value, action: f.action.value, times: Number(f.times.value) || 1, big: f.big.checked })

for (const [, name, rule] of GUARDS) {
  const li = el('li'), d = el('div')
  d.append(el('b', name), el('span', rule)); li.append(d, el('i')); list.append(li)
}
function mark(i, cls, label) { const li = list.children[i]; li.className = cls; li.querySelector('i').textContent = label }
function reset() { GUARDS.forEach((_, i) => mark(i, '', '')) }

function draw() {
  const v = values(), shown = { none: null, wrong: 'lk_wrong…', read: 'lk_read…', act: 'lk_act…' }[v.key]
  const lines = [`POST /v1/${v.action || 'items.list'}${shown && v.place === 'url' ? `?token=${shown}` : ''}`, `Host: ${v.host || LOCAL}`]
  if (v.origin) lines.push(`Origin: ${v.origin}`)
  if (shown && v.place === 'header') lines.push(`Authorization: Bearer ${shown}`)
  lines.push('', v.big ? '(1.1 MB of data)' : '{"id":"a1"}')
  if (v.times > 1) lines.push('', `# sent ${v.times} times`)
  $('raw').textContent = lines.join('\n')
}
function fill(p) { for (const [k, v] of Object.entries({ ...base, ...p })) k === 'big' ? (f.big.checked = v) : (f[k].value = v); draw() }
function press(b) { for (const x of $('presets').children) x.setAttribute('aria-pressed', String(x === b)) }
function clear() { turn++; reset(); verdict.replaceChildren(el('p', 'Ready when you are.')); $('go').disabled = false }

for (const [name, p] of PRESETS) {
  const b = el('button', name); b.type = 'button'
  b.onclick = () => { fill(p); press(b); knock() }
  $('presets').append(b)
}
form.addEventListener('input', () => { press(null); clear(); draw() })
form.addEventListener('submit', (e) => { e.preventDefault(); knock() })

async function knock() {
  const mine = ++turn
  reset(); $('go').disabled = true; verdict.replaceChildren(el('p', 'Checking…'))
  try {
    const r = await fetch('/api/knock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(values()) })
    const d = await r.json()
    if (!r.ok) throw new Error(d.error)
    if (mine !== turn) return
    const stop = d.guard ? GUARDS.findIndex((g) => g[0] === d.guard) : GUARDS.length
    for (let i = 0; i < GUARDS.length; i++) {
      if (i < stop) mark(i, 'pass', 'Passed')
      else if (i === stop) mark(i, 'stop', 'Stopped here')
      else mark(i, '', 'Not reached')
      if (!calm.matches && i <= stop) { await new Promise((ok) => setTimeout(ok, 90)); if (mine !== turn) return }
    }
    const head = el('strong', d.guard ? `Refused with ${d.status}` : 'Let in', d.guard ? 'out' : 'in')
    let why = d.guard ? GUARDS[stop][3] : 'This is how the app\'s own tools are meant to connect: from this computer, with a valid key, asking for something that key may do.'
    if (d.guard === 'rate') why = `The first ${d.passed} of ${d.times} requests got in. ${why}`
    verdict.replaceChildren(head, el('p', why), el('code', JSON.stringify(d.body)))
    if (innerWidth <= 900) verdict.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' })
  } catch (e) {
    if (mine === turn) { reset(); verdict.replaceChildren(el('strong', 'The demo didn\'t answer', 'out'), el('p', e instanceof TypeError || e instanceof SyntaxError ? 'Check your connection and try again.' : e.message)) }
  } finally { if (mine === turn) $('go').disabled = false }
}
fill(PRESETS[4][1]); press($('presets').children[4])
