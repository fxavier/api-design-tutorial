import type { Check } from './jwt.ts'

/* ---------- CORS ---------- */
export type CorsRequest = { pageOrigin: string; apiOrigin: string; method: string; headers: string[]; contentType: string; credentials: boolean }
export type CorsPolicy = { origins: string; methods: string; headers: string; credentials: boolean }
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)

export function cors(r: CorsRequest, p: CorsPolicy): { sameOrigin: boolean; preflight: boolean; readable: boolean; serverRan: boolean; checks: Check[] } {
  const checks: Check[] = []
  if (r.pageOrigin === r.apiOrigin) return { sameOrigin: true, preflight: false, readable: true, serverRan: true, checks: [{ name: 'Origin', ok: true, detail: 'Same origin: CORS does not apply' }] }
  const simpleCt = ['', 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data']
  const custom = [...r.headers.map((h) => h.toLowerCase()), ...(simpleCt.includes(r.contentType) ? [] : ['content-type'])]
  const simpleMethod = ['GET', 'HEAD', 'POST'].includes(r.method)
  const preflight = !simpleMethod || custom.length > 0
  const allowed = list(p.origins)
  const wildcard = allowed.includes('*')
  const originOk = allowed.includes(r.pageOrigin) || (wildcard && !r.credentials)
  checks.push({ name: 'Allow-Origin', ok: originOk, detail: originOk ? (wildcard ? '* matches a request without credentials' : `${r.pageOrigin} is listed`) : wildcard ? 'The browser refuses * when credentials are included' : `${r.pageOrigin} is not listed` })
  if (r.credentials) checks.push({ name: 'Allow-Credentials', ok: p.credentials, detail: p.credentials ? 'true' : 'Cookies were requested but the server did not answer true' })
  const readable1 = checks.every((c) => c.ok)
  if (!preflight) return { sameOrigin: false, preflight, readable: readable1, serverRan: true, checks }
  const methods = list(p.methods).map((m) => m.toUpperCase())
  const mOk = simpleMethod || methods.includes(r.method) || (methods.includes('*') && !r.credentials)
  checks.push({ name: 'Allow-Methods', ok: mOk, detail: mOk ? `${r.method} may be sent` : `${r.method} is not listed` })
  const hs = list(p.headers).map((h) => h.toLowerCase())
  for (const h of custom) {
    const ok = hs.includes(h) || (hs.includes('*') && !r.credentials && h !== 'authorization')
    checks.push({ name: 'Allow-Headers', ok, detail: ok ? `${h} may be sent` : h === 'authorization' && hs.includes('*') ? 'authorization must be listed by name, * does not cover it' : `${h} is not listed` })
  }
  const readable = checks.every((c) => c.ok)
  return { sameOrigin: false, preflight, readable, serverRan: readable, checks }
}

/* ---------- SQL injection, against a tiny in-memory SQL subset ---------- */
type Row = Record<string, string | number | boolean>
const TABLES: Record<string, Row[]> = {
  products: [
    { name: 'Kettle', price: '34.90', published: true },
    { name: 'Lamp', price: '59.00', published: true },
    { name: 'Prototype X', price: '0.00', published: false },
  ],
  users: [
    { email: 'ana@baobab.example', password_hash: '$argon2id$v=19$…Qx1', published: true },
    { email: 'admin@baobab.example', password_hash: '$argon2id$v=19$…9fk', published: true },
  ],
}
type Tok = { k: 'str' | 'num' | 'id' | 'sym'; v: string }
function tokens(sql: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < sql.length) {
    const c = sql[i]
    if (/\s/.test(c)) { i++; continue }
    if (sql.startsWith('--', i)) break
    if (c === "'") {
      let v = ''
      i++
      for (;;) {
        if (i >= sql.length) throw new Error('unterminated quoted string')
        if (sql[i] === "'" && sql[i + 1] === "'") { v += "'"; i += 2; continue }
        if (sql[i] === "'") { i++; break }
        v += sql[i++]
      }
      out.push({ k: 'str', v })
      continue
    }
    const m = /^(\d+(\.\d+)?|[A-Za-z_]\w*|<>|[=,();*])/.exec(sql.slice(i))
    if (!m) throw new Error(`syntax error at or near "${c}"`)
    out.push({ k: /^\d/.test(m[0]) ? 'num' : /^\w/.test(m[0]) ? 'id' : 'sym', v: m[0] })
    i += m[0].length
  }
  return out
}
export function runSql(sql: string): string[][] {
  const t = tokens(sql)
  let i = 0
  const is = (w: string) => t[i] !== undefined && t[i].k !== 'str' && t[i].v.toUpperCase() === w
  const fail = (): never => { throw new Error(t[i] ? `syntax error at or near "${t[i].v}"` : 'syntax error at end of input') }
  const eat = (w: string) => { if (!is(w)) fail(); i++ }
  const ident = () => (t[i]?.k === 'id' ? t[i++].v.toLowerCase() : fail())
  type Fn = (r: Row) => string | number | boolean
  const value = (): Fn => {
    const x = t[i]
    if (!x || x.k === 'sym') return fail()
    i++
    if (x.k === 'str') return () => x.v
    if (x.k === 'num') return () => Number(x.v)
    if (/^(true|false)$/i.test(x.v)) return () => x.v.toLowerCase() === 'true'
    return (r) => { const v = r[x.v.toLowerCase()]; if (v === undefined) throw new Error(`column "${x.v}" does not exist`); return v }
  }
  const cmp = (): Fn => {
    if (is('(')) { i++; const e = or(); eat(')'); return e }
    const a = value()
    if (is('=')) { i++; const b = value(); return (r) => String(a(r)) === String(b(r)) }
    if (is('<>')) { i++; const b = value(); return (r) => String(a(r)) !== String(b(r)) }
    return a
  }
  const and = (): Fn => { let l = cmp(); while (is('AND')) { i++; const a = l, b = cmp(); l = (r) => Boolean(a(r)) && Boolean(b(r)) } return l }
  function or(): Fn { let l = and(); while (is('OR')) { i++; const a = l, b = and(); l = (r) => Boolean(a(r)) || Boolean(b(r)) } return l }
  const select = (): string[][] => {
    eat('SELECT')
    const cols = [ident()]
    while (is(',')) { i++; cols.push(ident()) }
    eat('FROM')
    const name = ident()
    const table = TABLES[name]
    if (!table) throw new Error(`relation "${name}" does not exist`)
    let where: Fn = () => true
    if (is('WHERE')) { i++; where = or() }
    return table.filter((r) => Boolean(where(r))).map((r) => cols.map((c) => { if (r[c] === undefined) throw new Error(`column "${c}" does not exist`); return String(r[c]) }))
  }
  let rows = select()
  let width = rows[0]?.length
  while (is('UNION')) {
    i++
    if (is('ALL')) i++
    const more = select()
    if (width !== undefined && more[0] && more[0].length !== width) throw new Error('each UNION query must have the same number of columns')
    width ??= more[0]?.length
    rows = [...rows, ...more]
  }
  if (is(';')) i++
  if (i < t.length) fail()
  return rows
}
export function searchProducts(input: string, parameterised: boolean): { sql: string; params: string[]; rows: string[][]; error?: string } {
  if (parameterised) {
    const sql = 'SELECT name, price FROM products WHERE name = $1 AND published = true'
    // The driver sends the value separately: it can only ever be compared, never parsed.
    return { sql, params: [input], rows: TABLES.products.filter((r) => r.name === input && r.published).map((r) => [String(r.name), String(r.price)]) }
  }
  const sql = `SELECT name, price FROM products WHERE name = '${input}' AND published = true`
  try { return { sql, params: [], rows: runSql(sql) } } catch (e) { return { sql, params: [], rows: [], error: (e as Error).message } }
}

/* ---------- CSRF ---------- */
export type CsrfSetup = { auth: 'cookie' | 'bearer'; sameSite: 'Strict' | 'Lax' | 'None'; token: boolean; originCheck: boolean; attack: 'form-post' | 'get-link' }
export function csrf(o: CsrfSetup): { breached: boolean; why: string } {
  if (o.auth === 'bearer') return { breached: false, why: 'The browser never attaches an Authorization header by itself, so the forged request arrives anonymous: 401.' }
  if (o.sameSite === 'Strict') return { breached: false, why: 'SameSite=Strict: the cookie is not sent on any cross-site request.' }
  if (o.sameSite === 'Lax' && o.attack === 'form-post') return { breached: false, why: 'SameSite=Lax: the cookie is withheld on cross-site POST.' }
  if (o.originCheck && o.attack === 'form-post') return { breached: false, why: 'The server compared the Origin header with its own origin and answered 403.' }
  if (o.token) return { breached: false, why: 'The attacker page cannot read the CSRF token, so the request lacks it: 403.' }
  if (o.attack === 'get-link') return { breached: true, why: o.sameSite === 'Lax' ? 'Lax still sends cookies on top-level GET navigation, and this API changes state on GET. That is the real bug.' : 'The cookie was sent and the API changes state on GET. An Origin check does not help: navigation GETs carry no Origin header.' }
  return { breached: true, why: 'SameSite=None sends the cookie cross-site, and nothing else proves the user meant it.' }
}

/* ---------- XSS ---------- */
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
export function xss(input: string, o: { encode: boolean; csp: boolean; httpOnly: boolean }): { html: string; runs: boolean; why: string } {
  const html = `<p class="review">${o.encode ? escapeHtml(input) : input}</p>`
  const markup = /<script[\s>]|<[a-z][^>]*\son\w+\s*=|<[a-z][^>]*(href|src)\s*=\s*["']?\s*javascript:/i.test(html)
  if (!markup) return { html, runs: false, why: o.encode ? 'Encoded: the browser shows the characters as text instead of parsing them as tags.' : 'This input contains no active markup. Try one of the payloads.' }
  if (o.csp) return { html, runs: false, why: "The markup is in the page, but script-src 'self' without 'unsafe-inline' stops inline code. This is a second line of defence: fix the encoding too." }
  return { html, runs: true, why: o.httpOnly ? 'The script runs. HttpOnly hides the cookie from it, but it can still call the API as the user.' : 'The script runs and can read document.cookie, so the session can be stolen.' }
}
