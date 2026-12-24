import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import { b64url, hex, hmacSha256, sha256, utf8 } from '../src/engine/crypto.ts'
import { signJwt, verifyJwt } from '../src/engine/jwt.ts'
import { challengeFor, newFamily, runCodeFlow, spendRefresh } from '../src/engine/oauth.ts'
import { encodeProduct, route, topicMatch, transmit } from '../src/engine/protocols.ts'
import { decide, peak, traffic } from '../src/engine/limiter.ts'
import { cors, csrf, searchProducts, xss } from '../src/engine/websec.ts'
import { chained, errorBudget, pageThrough, retryStorm } from '../src/engine/resilience.ts'
import { abac, acl, rbac } from '../src/engine/policy.ts'
import { createStore } from '../src/engine/store.ts'
import { QUOTA, send } from '../src/engine/api.ts'
import { execute } from '../src/engine/graphql.ts'

test('sha256 and hmac agree with node:crypto at block boundaries', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 200]) {
    const s = 'x'.repeat(n)
    assert.equal(hex(sha256(utf8(s))), createHash('sha256').update(s).digest('hex'))
    assert.equal(hex(hmacSha256(utf8(s || 'k'), utf8('héllo'))), createHmac('sha256', s || 'k').update('héllo').digest('hex'))
  }
})
test('PKCE matches the RFC 7636 appendix B example', () => {
  assert.equal(challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
})
test('JWT verification', () => {
  const o = { secret: 's', issuer: 'i', audience: 'a', now: 1000 }
  const c = { iss: 'i', aud: 'a', exp: 2000, sub: 'u' }
  const t = signJwt(c, 's')
  assert.ok(verifyJwt(t, o).valid)
  assert.ok(!verifyJwt(t, { ...o, now: 2031 }).valid)
  assert.ok(!verifyJwt(t, { ...o, audience: 'b' }).valid)
  assert.ok(!verifyJwt(signJwt({ ...c, exp: '2030-01-01' }, 's'), o).valid, 'exp must be numeric')
  const [h, , s] = t.split('.')
  assert.ok(!verifyJwt(`${h}.${b64url(utf8(JSON.stringify({ ...c, role: 'admin' })))}.${s}`, o).valid)
  const none = signJwt(c, '', { alg: 'none' })
  assert.ok(!verifyJwt(none, o).valid)
  assert.ok(verifyJwt(none, { ...o, trustHeaderAlg: true }).valid, 'the simulated bug accepts it')
})
test('OAuth flow outcomes', () => {
  const b = { verifier: 'v'.repeat(43), stateValue: 's'.repeat(20) }
  assert.equal(runCodeFlow({ ...b, pkce: true, state: true, attack: 'none' }).outcome, 'success')
  assert.equal(runCodeFlow({ ...b, pkce: false, state: true, attack: 'intercept' }).outcome, 'breach')
  assert.equal(runCodeFlow({ ...b, pkce: true, state: false, attack: 'intercept' }).outcome, 'blocked')
  assert.equal(runCodeFlow({ ...b, pkce: false, state: false, attack: 'csrf' }).outcome, 'breach')
  assert.equal(runCodeFlow({ ...b, pkce: false, state: true, attack: 'csrf' }).outcome, 'blocked')
})
test('refresh reuse revokes the family', () => {
  let f = spendRefresh(newFamily(), 1, 'App')
  assert.equal(f.current, 2)
  f = spendRefresh(f, 1, 'Thief')
  assert.ok(f.revoked)
  assert.match(spendRefresh(f, 2, 'App').log.at(-1)!, /rejected/)
})
test('AMQP topic matching and routing', () => {
  assert.ok(topicMatch('order.*', 'order.paid'))
  assert.ok(!topicMatch('order.*', 'order.paid.eu'))
  assert.ok(topicMatch('order.#', 'order') && topicMatch('#', '') && topicMatch('#.eu', 'order.paid.eu'))
  const b = [{ queue: 'a', key: 'order.paid' }, { queue: 'b', key: 'order.*' }, { queue: 'b', key: '#' }]
  assert.deepEqual(route('topic', b, 'order.paid'), ['a', 'b'])
  assert.deepEqual(route('direct', b, 'order.paid'), ['a'])
  assert.deepEqual(route('fanout', b, 'x'), ['a', 'b'])
})
test('transport: UDP drops, TCP blocks everything behind a loss, QUIC only the stream', () => {
  const [tcp, udp, quic] = (['tcp', 'udp', 'quic'] as const).map((m) => transmit(m, 20, 20, 3))
  assert.ok(udp.some((p) => p.delivered === null))
  assert.ok(tcp.every((p, i) => p.delivered !== null && (i === 0 || p.delivered >= tcp[i - 1].delivered!)))
  const total = (x: typeof tcp) => x.reduce((s, p) => s + p.delivered!, 0)
  assert.ok(total(quic) < total(tcp))
})
test('protobuf bytes match protoc for a known message', () => {
  const f = encodeProduct({ id: 'a', name: 'hi', priceCents: 300, inStock: true, tags: ['t'] })
  assert.deepEqual(f.flatMap((x) => x.bytes), [0x0a, 1, 0x61, 0x12, 2, 0x68, 0x69, 0x18, 0xac, 2, 0x20, 1, 0x2a, 1, 0x74])
})
test('rate limiters: only the fixed window doubles at the edge', () => {
  const a = traffic('edge', 1000)
  const p = (x: Parameters<typeof decide>[0]) => peak(a, decide(x, a, 10, 1000), 1000)
  assert.equal(p('fixed'), 20)
  assert.equal(p('sliding-log'), 10)
  assert.ok(p('sliding-counter') <= 12 && p('token-bucket') <= 12)
})
test('CORS', () => {
  const r = { pageOrigin: 'https://shop.example', apiOrigin: 'https://api.example', method: 'GET', headers: [], contentType: '', credentials: false }
  const p = { origins: '*', methods: 'GET', headers: '', credentials: false }
  assert.ok(cors(r, p).readable && !cors(r, p).preflight)
  assert.ok(!cors({ ...r, credentials: true }, { ...p, credentials: true }).readable)
  const post = { ...r, method: 'POST', contentType: 'application/json' }
  assert.ok(cors(post, p).preflight && !cors(post, p).serverRan)
  const form = cors({ ...r, method: 'POST', contentType: 'text/plain' }, { ...p, origins: 'https://other.example' })
  assert.ok(!form.readable && form.serverRan, 'simple requests still reach the server')
  assert.ok(!cors({ ...r, headers: ['Authorization'] }, { ...p, headers: '*' }).readable)
})
test('SQL injection works only when concatenated', () => {
  assert.deepEqual(searchProducts('Kettle', false).rows, [['Kettle', '34.90']])
  assert.equal(searchProducts("' OR 1=1 --", false).rows.length, 3)
  assert.ok(searchProducts("' UNION SELECT email, password_hash FROM users --", false).rows.flat().includes('admin@baobab.example'))
  assert.ok(searchProducts("O'Brien", false).error)
  for (const x of ["' OR 1=1 --", "O'Brien"]) assert.deepEqual(searchProducts(x, true).rows, [])
})
test('CSRF and XSS verdicts', () => {
  const b = { auth: 'cookie', sameSite: 'None', token: false, originCheck: false, attack: 'form-post' } as const
  assert.ok(csrf(b).breached)
  assert.ok(!csrf({ ...b, sameSite: 'Lax' }).breached && csrf({ ...b, sameSite: 'Lax', attack: 'get-link' }).breached)
  assert.ok(!csrf({ ...b, auth: 'bearer' }).breached && !csrf({ ...b, token: true }).breached)
  const evil = '<img src=x onerror=alert(1)>'
  const off = { encode: false, csp: false, httpOnly: false }
  assert.ok(xss(evil, off).runs && !xss(evil, { ...off, encode: true }).runs && !xss(evil, { ...off, csp: true }).runs)
})
test('resilience maths', () => {
  assert.ok(Math.abs(errorBudget(99.9, 30, 1e6).minutes - 43.2) < 1e-6)
  assert.equal(errorBudget(99.9, 30, 1e6).failures, 1000)
  assert.ok(Math.abs(chained(99.9, 5) - 99.501) < 0.001)
  assert.equal(pageThrough('offset', 20, 5, 2).duplicates.length, 2)
  assert.equal(pageThrough('cursor', 20, 5, 2).duplicates.length, 0)
  assert.ok(Math.max(...retryStorm(500, 'full')) < Math.max(...retryStorm(500, 'none')) / 2)
})
test('policies disagree where they should', () => {
  const o = { id: 'ord_1', owner: 'ana', region: 'PT', amount: 300, acl: { rui: ['read'] as const } } as never
  const ana = { id: 'ana', role: 'customer', region: 'PT', mfa: false } as const
  const sup = { id: 'sup', role: 'support', region: 'PT', mfa: false } as const
  assert.ok(!rbac(ana, 'read').allow && abac(ana, 'read', o, { hour: 10 }).allow)
  assert.ok(rbac(sup, 'refund').allow && !abac(sup, 'refund', o, { hour: 10 }).allow)
  assert.ok(abac({ ...sup, mfa: true }, 'refund', o, { hour: 10 }).allow && !abac({ ...sup, mfa: true }, 'refund', o, { hour: 20 }).allow)
  assert.ok(acl({ ...ana, id: 'rui' }, 'read', o).allow && !acl(ana, 'read', o).allow)
})

const J = { 'Content-Type': 'application/json' }
const as = (t: string) => ({ Authorization: `Bearer demo-${t}` })
test('REST: listing, cursor walk, parameters', () => {
  const s = createStore()
  const seen: string[] = []
  let url = '/v1/products?limit=7&sort=-priceCents'
  for (let i = 0; i < 9 && url; i++) {
    const r = send(s, { method: 'GET', url, headers: {}, body: '' }, i * 60000)
    assert.equal(r.status, 200)
    seen.push(...(r.body as any).data.map((p: any) => p.id))
    url = /<(.+)>/.exec(r.headers.Link ?? '')?.[1] ?? ''
  }
  assert.equal(new Set(seen).size, 24)
  assert.equal(seen.length, 24)
  for (const bad of ['?limit=0', '?sort=color', '?colour=red', '?cursor=zzz']) assert.equal(send(s, { method: 'GET', url: '/v1/products' + bad, headers: {}, body: '' }, 0).status, 400)
})
test('REST: status codes', () => {
  const s = createStore()
  const go = (method: string, url: string, headers: Record<string, string> = {}, body = '') => send(s, { method, url, headers, body }, 0)
  assert.equal(go('GET', '/v1/products/prd_1', { 'If-None-Match': '"prd_1-v1"' }).status, 304)
  assert.equal(go('PATCH', '/v1/products/prd_1', as('ana')).status, 403)
  assert.equal(go('PATCH', '/v1/products/prd_1', as('admin')).status, 428)
  const mp = { ...as('admin'), 'If-Match': '"prd_1-v1"', 'Content-Type': 'application/merge-patch+json' }
  assert.equal(go('PATCH', '/v1/products/prd_1', mp, '{"stock":3}').status, 200)
  assert.equal(go('PATCH', '/v1/products/prd_1', mp, '{"stock":3}').status, 412)
  assert.equal(go('DELETE', '/v1/products').status, 405)
  assert.equal(go('OPTIONS', '/v1/products').status, 204)
  assert.equal(go('GET', '/v1/orders').status, 401)
  assert.equal(go('GET', '/v1/orders/ord_1002', as('ana')).status, 404, 'no BOLA')
  assert.equal(go('GET', '/v1/products', { Accept: 'text/csv' }).status, 406)
  assert.equal(go('POST', '/v1/orders/ord_1003/cancellation', as('ana')).status, 409)
  assert.equal(go('GET', '/nope').status, 404)
})
test('REST: orders are idempotent', () => {
  const s = createStore()
  const go = (key: string | null, body: string) => send(s, { method: 'POST', url: '/v1/orders', headers: { ...as('ana'), ...J, ...(key ? { 'Idempotency-Key': key } : {}) }, body }, 0)
  const body = '{"items":[{"productId":"prd_1","quantity":2}]}'
  assert.equal(go(null, body).status, 400)
  const a = go('k1', body), b = go('k1', body)
  assert.equal(a.status, 201)
  assert.deepEqual(a.body, b.body)
  assert.equal(b.headers['Idempotent-Replayed'], 'true')
  assert.equal(s.products[0].stock, 10)
  assert.equal(go('k1', '{"items":[{"productId":"prd_2","quantity":1}]}').status, 422)
  assert.equal(go('k2', '{"items":[]}').status, 422)
  assert.equal(go('k3', '{oops').status, 400)
  assert.equal(go('k4', '{"items":[{"productId":"prd_3","quantity":1}]}').status, 409)
})
test('REST: quota', () => {
  const s = createStore()
  const go = (t: number) => send(s, { method: 'GET', url: '/v1/products', headers: {}, body: '' }, t)
  for (let i = 0; i < QUOTA.limit; i++) assert.equal(go(0).status, 200)
  assert.equal(go(0).status, 429)
  assert.ok(go(0).headers['Retry-After'])
  assert.equal(go(QUOTA.windowMs).status, 200)
})
test('GraphQL', () => {
  const s = createStore()
  const r = execute(s, null, 'query($n: Int){ top: products(first:$n){ name reviews{ rating author{ name } } } }', { n: 4 })
  assert.equal(r.status, 200)
  assert.equal((r.body.data as any).top.length, 4)
  assert.deepEqual([r.stats!.naiveReads, r.stats!.batchedReads], [1 + 4 + 5, 3])
  assert.equal(execute(s, null, '{ me { name } }').body.errors![0].extensions!.code, 'UNAUTHENTICATED')
  assert.equal(execute(s, null, '{ products { colour } }').status, 400)
  assert.equal(execute(s, null, '{ products { name }').status, 400)
  assert.match(execute(s, null, '{products(first:50){reviews(first:50){id}}}').body.errors![0].message, /cost/)
  assert.match(execute(s, null, '{products(first:1){reviews(first:1){product{reviews(first:1){product{reviews(first:1){product{id}}}}}}}}').body.errors![0].message, /depth/)
  const m = 'mutation{addReview(input:{productId:"prd_1",rating:9,body:"x"}){review{id} userErrors{field}}}'
  assert.equal((execute(s, 'usr_ana', m).body.data as any).addReview.userErrors[0].field, 'rating')
  assert.equal((execute(s, 'usr_ana', m.replace('9', '4')).body.data as any).addReview.review.id, 'rev_6')
})
