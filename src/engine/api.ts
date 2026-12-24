import { b64url, fromB64url, utf8 } from './crypto.ts'
import { execute, type GqlStats } from './graphql.ts'
import type { OrderRow, Product, Store } from './store.ts'

export type ApiRequest = { method: string; url: string; headers: Record<string, string>; body: string }
export type ApiResponse = { status: number; reason: string; headers: Record<string, string>; body: unknown; stats?: GqlStats }

export const REASONS: Record<number, string> = {
  200: 'OK', 201: 'Created', 204: 'No Content', 304: 'Not Modified', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found',
  405: 'Method Not Allowed', 406: 'Not Acceptable', 409: 'Conflict', 412: 'Precondition Failed', 415: 'Unsupported Media Type',
  422: 'Unprocessable Content', 428: 'Precondition Required', 429: 'Too Many Requests',
}
export const TOKENS: Record<string, { userId: string; scopes: string[] }> = {
  'demo-ana': { userId: 'usr_ana', scopes: ['orders:read', 'orders:write'] },
  'demo-rui': { userId: 'usr_rui', scopes: ['orders:read'] },
  'demo-admin': { userId: 'usr_admin', scopes: ['orders:read', 'orders:write', 'products:write'] },
}
export const QUOTA = { limit: 20, windowMs: 30_000 }

type FieldError = { pointer: string; detail: string }
class Problem extends Error {
  status: number; type: string; detail: string; headers: Record<string, string>; errors?: FieldError[]
  constructor(status: number, type: string, title: string, detail: string, headers: Record<string, string> = {}, errors?: FieldError[]) {
    super(title)
    this.status = status; this.type = type; this.detail = detail; this.headers = headers; this.errors = errors
  }
}
type Reply = { status: number; headers?: Record<string, string>; body?: unknown; stats?: GqlStats }

const SORTABLE = ['name', 'priceCents', 'stock'] as const
const FIELDS = ['id', 'name', 'category', 'priceCents', 'stock']
const PARAMS = ['category', 'q', 'minPrice', 'maxPrice', 'sort', 'limit', 'cursor', 'fields']
const etag = (p: Product) => `"${p.id}-v${p.version}"`
const show = ({ version: _v, ...p }: Product) => p

export function send(store: Store, req: ApiRequest, now = Date.now()): ApiResponse {
  const h = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase().trim(), v.trim()]))
  const method = req.method.toUpperCase()
  const [path, query = ''] = req.url.trim().split('?')
  const token = /^Bearer (.+)$/i.exec(h.authorization ?? '')?.[1]
  const base: Record<string, string> = {}
  let reply: Reply
  try {
    const key = token ?? 'anonymous'
    let u = store.usage.get(key)
    if (!u || now - u.start >= QUOTA.windowMs) { u = { start: now, count: 0 }; store.usage.set(key, u) }
    const reset = Math.ceil((u.start + QUOTA.windowMs - now) / 1000)
    base['RateLimit-Policy'] = `"default";q=${QUOTA.limit};w=${QUOTA.windowMs / 1000}`
    if (u.count >= QUOTA.limit) {
      base.RateLimit = `"default";r=0;t=${reset}`
      throw new Problem(429, 'rate-limited', 'Too many requests', `The quota is ${QUOTA.limit} requests per ${QUOTA.windowMs / 1000} s. Try again in ${reset} s.`, { 'Retry-After': String(reset) })
    }
    u.count++
    base.RateLimit = `"default";r=${QUOTA.limit - u.count};t=${reset}`
    if (h.accept && !/\*\/\*|application\/(\*|json|problem\+json)/.test(h.accept)) throw new Problem(406, 'not-acceptable', 'Not acceptable', 'This API can only produce application/json.')
    reply = dispatch(store, method === 'HEAD' ? 'GET' : method, path, new URLSearchParams(query), h, req.body, token, now)
  } catch (e) {
    if (!(e instanceof Problem)) throw e
    reply = {
      status: e.status,
      headers: { 'Content-Type': 'application/problem+json', ...e.headers },
      body: { type: `https://api.baobab.example/problems/${e.type}`, title: e.message, status: e.status, detail: e.detail, instance: path, ...(e.errors ? { errors: e.errors } : {}) },
    }
  }
  const headers = { ...(reply.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...reply.headers, ...base }
  return { status: reply.status, reason: REASONS[reply.status] ?? '', headers, body: method === 'HEAD' ? undefined : reply.body, stats: reply.stats }
}

function dispatch(store: Store, method: string, path: string, q: URLSearchParams, h: Record<string, string>, raw: string, token: string | undefined, now: number): Reply {
  const caller = (scope: string) => {
    if (!token) throw new Problem(401, 'unauthenticated', 'Authentication required', 'Send a bearer token in the Authorization header.', { 'WWW-Authenticate': 'Bearer realm="baobab"' })
    const t = TOKENS[token]
    if (!t) throw new Problem(401, 'invalid-token', 'Invalid token', 'The token is unknown or expired.', { 'WWW-Authenticate': 'Bearer error="invalid_token"' })
    if (scope && !t.scopes.includes(scope)) throw new Problem(403, 'insufficient-scope', 'Insufficient scope', `This operation needs the scope ${scope}.`, { 'WWW-Authenticate': `Bearer error="insufficient_scope", scope="${scope}"` })
    return t
  }
  const json = (type = 'application/json'): Record<string, unknown> => {
    if ((h['content-type'] ?? '').split(';')[0].toLowerCase() !== type) throw new Problem(415, 'unsupported-media-type', 'Unsupported media type', `Send the body as ${type}.`)
    let v: unknown
    try { v = JSON.parse(raw) } catch { throw new Problem(400, 'malformed-json', 'Malformed JSON', 'The body could not be parsed as JSON.') }
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Problem(400, 'malformed-json', 'Malformed request', 'The body must be a JSON object.')
    return v as Record<string, unknown>
  }
  const invalid = (errors: FieldError[]) => new Problem(422, 'validation-failed', 'Validation failed', `${errors.length} field${errors.length > 1 ? 's are' : ' is'} invalid.`, {}, errors)
  const allow = (...m: string[]): Reply => {
    const list = [...m, ...(m.includes('GET') ? ['HEAD'] : []), 'OPTIONS'].join(', ')
    if (method === 'OPTIONS') return { status: 204, headers: { Allow: list } }
    throw new Problem(405, 'method-not-allowed', 'Method not allowed', `${method} is not supported on ${path}.`, { Allow: list })
  }
  const missing = () => new Problem(404, 'not-found', 'Not found', `Nothing lives at ${path}.`)
  const parts = path.split('/').filter(Boolean)
  if (parts[0] !== 'v1') throw new Problem(404, 'not-found', 'Not found', 'Paths start with /v1, for example /v1/products.')
  const [, root, id, sub] = parts

  if (root === 'graphql' && !id) {
    if (method !== 'POST') return allow('POST')
    const b = json()
    const r = execute(store, token ? caller('').userId : null, String(b.query ?? ''), (b.variables ?? {}) as Record<string, unknown>)
    return { status: r.status, body: r.body, stats: r.stats }
  }

  const checkProduct = (b: Record<string, unknown>, partial: boolean) => {
    const errors: FieldError[] = []
    const need = (k: string, ok: (v: unknown) => boolean, detail: string) => { if (!(partial && !(k in b)) && !ok(b[k])) errors.push({ pointer: `/${k}`, detail }) }
    need('name', (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 80, 'Must be text with 1 to 80 characters')
    need('category', (v) => typeof v === 'string' && v.length > 0, 'Must be text')
    need('priceCents', (v) => Number.isInteger(v) && (v as number) >= 0, 'Must be a whole number of cents, 0 or more')
    need('stock', (v) => Number.isInteger(v) && (v as number) >= 0, 'Must be a whole number, 0 or more')
    for (const k of Object.keys(b)) if (!FIELDS.slice(1).includes(k)) errors.push({ pointer: `/${k}`, detail: 'Unknown or read-only property' })
    if (errors.length) throw invalid(errors)
  }

  if (root === 'products' && !id) {
    if (method === 'GET') return listProducts(store, q)
    if (method !== 'POST') return allow('GET', 'POST')
    caller('products:write')
    const b = json()
    checkProduct(b, false)
    const p = { ...(b as Omit<Product, 'id' | 'version'>), id: `prd_${Math.max(0, ...store.products.map((x) => Number(x.id.slice(4)))) + 1}`, version: 1 }
    store.products.push(p)
    return { status: 201, headers: { Location: `/v1/products/${p.id}`, ETag: etag(p) }, body: show(p) }
  }
  if (root === 'products' && !sub) {
    if (!['GET', 'PUT', 'PATCH', 'DELETE'].includes(method)) return allow('GET', 'PUT', 'PATCH', 'DELETE')
    if (method !== 'GET') caller('products:write')
    const p = store.products.find((x) => x.id === id)
    if (!p) throw missing()
    if (method === 'GET') {
      const cache = { ETag: etag(p), 'Cache-Control': 'public, max-age=60' }
      if ((h['if-none-match'] ?? '').split(',').some((x) => ['*', etag(p)].includes(x.trim().replace(/^W\//, '')))) return { status: 304, headers: cache }
      return { status: 200, headers: cache, body: show(p) }
    }
    if (!h['if-match']) throw new Problem(428, 'precondition-required', 'Precondition required', 'Send If-Match with the ETag you last read, so you do not overwrite someone else\'s change.')
    if (h['if-match'] !== '*' && h['if-match'] !== etag(p)) throw new Problem(412, 'precondition-failed', 'Precondition failed', `The product changed since you read it. The current ETag is ${etag(p)}.`)
    if (method === 'DELETE') { store.products.splice(store.products.indexOf(p), 1); return { status: 204 } }
    const b = json(method === 'PATCH' ? 'application/merge-patch+json' : 'application/json')
    checkProduct(b, method === 'PATCH')
    Object.assign(p, b, { version: p.version + 1 })
    return { status: 200, headers: { ETag: etag(p) }, body: show(p) }
  }

  if (root === 'orders' && !id) {
    if (method === 'GET') { const t = caller('orders:read'); return { status: 200, headers: { 'Cache-Control': 'private, no-store' }, body: { data: store.orders.filter((o) => o.userId === t.userId) } } }
    if (method !== 'POST') return allow('GET', 'POST')
    const t = caller('orders:write')
    const key = h['idempotency-key']
    if (!key) throw new Problem(400, 'idempotency-key-required', 'Idempotency-Key required', 'Send a unique Idempotency-Key so this order can be retried safely.')
    const b = json()
    const slot = `${t.userId}:${key}`
    const fingerprint = JSON.stringify(b)
    const seen = store.idempotency.get(slot)
    if (seen && seen.fingerprint !== fingerprint) throw new Problem(422, 'idempotency-key-reused', 'Idempotency-Key reused', 'This key was already used with a different body.')
    if (seen) return { ...seen.response, headers: { ...seen.response.headers, 'Idempotent-Replayed': 'true' } }
    const reply = createOrder(store, t.userId, b, now, invalid)
    store.idempotency.set(slot, { fingerprint, response: { status: 201, headers: reply.headers!, body: structuredClone(reply.body) } })
    return reply
  }
  if (root === 'orders' && (!sub || sub === 'cancellation')) {
    if (method !== (sub ? 'POST' : 'GET')) return allow(sub ? 'POST' : 'GET')
    const t = caller(sub ? 'orders:write' : 'orders:read')
    const o = store.orders.find((x) => x.id === id)
    // Same answer for "does not exist" and "not yours": do not confirm that an id is valid.
    if (!o || o.userId !== t.userId) throw missing()
    if (!sub) return { status: 200, headers: { 'Cache-Control': 'private, no-store' }, body: o }
    if (o.status !== 'pending') throw new Problem(409, 'order-not-cancellable', 'Order cannot be cancelled', `The order is ${o.status}. Only pending orders can be cancelled.`)
    o.status = 'cancelled'
    for (const l of o.items) { const p = store.products.find((x) => x.id === l.productId); if (p) p.stock += l.quantity }
    return { status: 200, body: o }
  }
  if (root === 'users' && id && sub === 'orders') {
    if (method !== 'GET') return allow('GET')
    const t = caller('orders:read')
    if (id !== t.userId && id !== 'me') throw missing()
    return { status: 200, headers: { 'Cache-Control': 'private, no-store' }, body: { data: store.orders.filter((o) => o.userId === t.userId) } }
  }
  throw missing()
}

function createOrder(store: Store, userId: string, b: Record<string, unknown>, now: number, invalid: (e: FieldError[]) => Problem): Reply {
  const errors: FieldError[] = []
  const items = Array.isArray(b.items) ? (b.items as { productId?: unknown; quantity?: unknown }[]) : []
  if (!items.length) errors.push({ pointer: '/items', detail: 'Must contain at least one item' })
  items.forEach((it, i) => {
    if (!store.products.some((p) => p.id === it?.productId)) errors.push({ pointer: `/items/${i}/productId`, detail: 'Product does not exist' })
    if (!Number.isInteger(it?.quantity) || (it.quantity as number) < 1) errors.push({ pointer: `/items/${i}/quantity`, detail: 'Must be a whole number, 1 or more' })
  })
  if (errors.length) throw invalid(errors)
  const need = new Map<string, number>()
  for (const it of items as OrderRow['items']) need.set(it.productId, (need.get(it.productId) ?? 0) + it.quantity)
  const lines = [...need].map(([productId, quantity]) => ({ product: store.products.find((p) => p.id === productId)!, quantity }))
  const short = lines.find((l) => l.product.stock < l.quantity)
  if (short) throw new Problem(409, 'out-of-stock', 'Out of stock', `Only ${short.product.stock} of ${short.product.name} left.`)
  for (const l of lines) l.product.stock -= l.quantity
  const o: OrderRow = {
    id: `ord_${1001 + store.orders.length}`, userId, status: 'pending',
    totalCents: lines.reduce((s, l) => s + l.product.priceCents * l.quantity, 0), // the price always comes from the server
    items: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity })), createdAt: new Date(now).toISOString(),
  }
  store.orders.push(o)
  return { status: 201, headers: { Location: `/v1/orders/${o.id}` }, body: o }
}

function listProducts(store: Store, q: URLSearchParams): Reply {
  const bad = (detail: string) => new Problem(400, 'invalid-parameter', 'Invalid query parameter', detail)
  for (const k of q.keys()) if (!PARAMS.includes(k)) throw bad(`Unknown parameter "${k}". Supported: ${PARAMS.join(', ')}.`)
  const num = (k: string) => { const v = q.get(k); if (v === null) return null; if (!/^\d+$/.test(v)) throw bad(`${k} must be a whole number.`); return Number(v) }
  const limit = num('limit') ?? 5
  if (limit < 1 || limit > 50) throw bad('limit must be between 1 and 50.')
  const sort = q.get('sort') ?? 'name'
  const desc = sort.startsWith('-')
  const key = sort.replace(/^-/, '') as (typeof SORTABLE)[number]
  if (!SORTABLE.includes(key)) throw bad(`sort must be one of ${SORTABLE.join(', ')}, with an optional - prefix.`)
  const fields = q.get('fields')?.split(',')
  if (fields?.some((f) => !FIELDS.includes(f))) throw bad(`fields must be a subset of ${FIELDS.join(', ')}.`)
  const min = num('minPrice'), max = num('maxPrice'), text = q.get('q')?.toLowerCase(), cat = q.get('category')
  // The id breaks ties, so the order is total and the cursor never skips or repeats a row.
  const cmp = (a: [string | number, string], b: [string | number, string]) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) * (desc ? -1 : 1)
  const rows = store.products
    .filter((p) => (!cat || p.category === cat) && (!text || p.name.toLowerCase().includes(text)) && (min === null || p.priceCents >= min) && (max === null || p.priceCents <= max))
    .sort((a, b) => cmp([a[key], a.id], [b[key], b.id]))
  let from = rows
  const cursor = q.get('cursor')
  if (cursor) {
    let c: { s: string; v: string | number; id: string }
    try { c = JSON.parse(new TextDecoder().decode(fromB64url(cursor))) } catch { throw bad('cursor is not valid. Use nextCursor from a previous response.') }
    if (c.s !== sort) throw bad('cursor belongs to a different sort order.')
    from = rows.filter((p) => cmp([p[key], p.id], [c.v, c.id]) > 0)
  }
  const page = from.slice(0, limit)
  const last = page.at(-1)
  const nextCursor = last && from.length > limit ? b64url(utf8(JSON.stringify({ s: sort, v: last[key], id: last.id }))) : null
  const next = new URLSearchParams(q)
  if (nextCursor) next.set('cursor', nextCursor)
  const data = page.map(show).map((p) => (fields ? Object.fromEntries(fields.map((f) => [f, p[f as keyof typeof p]])) : p))
  return { status: 200, headers: { 'Cache-Control': 'public, max-age=30', ...(nextCursor ? { Link: `</v1/products?${next}>; rel="next"` } : {}) }, body: { data, nextCursor } }
}
