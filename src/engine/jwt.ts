import { b64url, fromB64url, hmacSha256, utf8 } from './crypto.ts'

export type Claims = Record<string, unknown>
export type Check = { name: string; ok: boolean; detail: string }

export function signJwt(claims: Claims, secret: string, header: Claims = { alg: 'HS256', typ: 'at+jwt' }): string {
  const input = `${b64url(utf8(JSON.stringify(header)))}.${b64url(utf8(JSON.stringify(claims)))}`
  if (header.alg === 'none') return `${input}.`
  return `${input}.${b64url(hmacSha256(utf8(secret), utf8(input)))}`
}

export function decodeJwt(token: string): { header: Claims; payload: Claims; signature: string } {
  const parts = token.trim().split('.')
  if (parts.length !== 3) throw new Error(`A signed JWT has 3 parts separated by dots, this has ${parts.length}`)
  const read = (s: string, what: string): Claims => {
    try { return JSON.parse(new TextDecoder().decode(fromB64url(s))) as Claims } catch { throw new Error(`The ${what} is not base64url-encoded JSON`) }
  }
  return { header: read(parts[0], 'header'), payload: read(parts[1], 'payload'), signature: parts[2] }
}

function constantTimeEqual(a: string, b: string) {
  let diff = a.length ^ b.length
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0)
  return diff === 0
}

export type VerifyOptions = { secret: string; issuer: string; audience: string; now: number; leeway?: number; trustHeaderAlg?: boolean }

/** Returns every check in order. `trustHeaderAlg` reproduces the classic "alg: none" library bug. */
export function verifyJwt(token: string, o: VerifyOptions): { valid: boolean; checks: Check[]; payload?: Claims } {
  const checks: Check[] = []
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail })
  let d: ReturnType<typeof decodeJwt>
  try { d = decodeJwt(token) } catch (e) { add('Structure', false, (e as Error).message); return { valid: false, checks } }
  add('Structure', true, 'Three base64url parts')
  const leeway = o.leeway ?? 30
  const alg = d.header.alg
  if (o.trustHeaderAlg && alg === 'none') {
    add('Algorithm', true, 'BUG: the server believed the token when it said "alg: none"')
    add('Signature', true, 'BUG: skipped, so anyone can forge claims')
  } else {
    add('Algorithm', alg === 'HS256', alg === 'HS256' ? 'HS256 is on the server allowlist' : `"${String(alg)}" is not on the server allowlist (HS256)`)
    const [h, p] = token.trim().split('.')
    const expected = b64url(hmacSha256(utf8(o.secret), utf8(`${h}.${p}`)))
    const ok = constantTimeEqual(expected, d.signature)
    add('Signature', ok, ok ? 'HMAC matches header.payload' : 'HMAC does not match: content or key differs')
  }
  const { exp, nbf, iss, aud } = d.payload
  if (typeof exp !== 'number') add('exp', false, 'Missing, or not a NumericDate (seconds since 1970)')
  else add('exp', o.now < exp + leeway, o.now < exp + leeway ? `Expires in ${Math.round(exp - o.now)} s` : `Expired ${Math.round(o.now - exp)} s ago`)
  if (nbf !== undefined) add('nbf', typeof nbf === 'number' && o.now >= nbf - leeway, 'Not-before time')
  add('iss', iss === o.issuer, iss === o.issuer ? 'Issued by the trusted issuer' : `Expected ${o.issuer}, got ${String(iss)}`)
  const auds = Array.isArray(aud) ? aud : [aud]
  add('aud', auds.includes(o.audience), auds.includes(o.audience) ? 'Token is meant for this API' : `Token is for ${auds.join(', ')}, not ${o.audience}`)
  return { valid: checks.every((c) => c.ok), checks, payload: d.payload }
}
