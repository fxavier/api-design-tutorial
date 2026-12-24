import { useMemo, useState } from 'react'
import { randomToken } from '../engine/crypto.ts'
import { decodeJwt, signJwt, verifyJwt } from '../engine/jwt.ts'
import { challengeFor, newFamily, runCodeFlow, spendRefresh, type Attack } from '../engine/oauth.ts'
import { abac, acl, rbac, type Action, type Order, type Role } from '../engine/policy.ts'
import { CheckList, Choice, Code, Slider, Toggle, Tool, Verdict, cx } from '../components/ui.tsx'

const ISS = 'https://auth.baobab.example', AUD = 'https://api.baobab.example', SECRET = 'demo-secret-do-not-reuse-0123456789'
const claims = (now: number, over = {}) => ({ iss: ISS, aud: AUD, sub: 'usr_ana', scope: 'orders:read', iat: now, exp: now + 900, ...over })

export function JwtTool() {
  const [now] = useState(() => Math.floor(Date.now() / 1000))
  const [bug, setBug] = useState(false)
  const good = useMemo(() => signJwt(claims(now), SECRET), [now])
  const samples: [string, () => string][] = [
    ['Valid token', () => good],
    ['Expired', () => signJwt(claims(now, { iat: now - 4000, exp: now - 3100 }), SECRET)],
    ['Meant for another API', () => signJwt(claims(now, { aud: 'https://billing.baobab.example' }), SECRET)],
    ['Claims edited by hand', () => { const [h, , s] = good.split('.'); return `${h}.${signJwt(claims(now, { sub: 'usr_admin', scope: 'products:write' }), 'x').split('.')[1]}.${s}` }],
    ['Forged with alg: none', () => signJwt(claims(now, { sub: 'usr_admin' }), '', { alg: 'none', typ: 'JWT' })],
    ['exp written as a date', () => signJwt(claims(now, { exp: '2027-09-10' }), SECRET)],
  ]
  const [pick, setPick] = useState(0)
  const [token, setToken] = useState(good)
  const result = verifyJwt(token, { secret: SECRET, issuer: ISS, audience: AUD, now, trustHeaderAlg: bug })
  let decoded: { header: unknown; payload: unknown } | null = null
  try { const d = decodeJwt(token); decoded = { header: d.header, payload: d.payload } } catch { /* the first check reports it */ }
  return (
    <Tool title="JWT inspector" intro="Decode a token and run the checks a resource server must run. Signatures here are real HMAC-SHA256." controls={<>
      <label className="block"><span className="mb-1 block font-semibold">Sample</span><select className="field" value={pick} onChange={(e) => { const i = Number(e.target.value); setPick(i); setToken(samples[i][1]()) }}>{samples.map(([n], i) => <option key={n} value={i}>{n}</option>)}</select></label>
      <label className="block"><span className="mb-1 block font-semibold">Token</span><textarea className="field field-code break-all" rows={9} spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} /></label>
      <Toggle label="Vulnerable verifier" hint="Trusts the alg written in the token" checked={bug} onChange={setBug} />
    </>}>
      <Verdict ok={result.valid && !bug} title={result.valid ? (bug ? 'Accepted, by a verifier you should not ship' : 'Accepted') : 'Rejected: answer 401'} />
      <CheckList items={result.checks} />
      {decoded && <><Code lang="json" code={JSON.stringify(decoded, null, 2)} className="rounded-lg" /><p className="text-mute">Decoding needed no key. Anyone holding a JWT can read it, so never put secrets in claims.</p></>}
    </Tool>
  )
}

export function OauthTool() {
  const [pkce, setPkce] = useState(true)
  const [state, setState] = useState(true)
  const [attack, setAttack] = useState<Attack>('none')
  const [verifier, setVerifier] = useState(() => randomToken())
  const [stateValue] = useState(() => randomToken(16))
  const r = runCodeFlow({ pkce, state, attack, verifier, stateValue })
  const tone = { ok: 'border-line', attack: 'border-put', blocked: 'border-get', breach: 'border-del' }
  return (
    <Tool title="Authorization code flow" intro="Run the flow, then attack it with and without its protections." controls={<>
      <Choice label="Scenario" value={attack} onChange={setAttack} options={[{ id: 'none', label: 'Normal login' }, { id: 'intercept', label: 'Code intercepted' }, { id: 'csrf', label: 'Login CSRF' }]} />
      <Toggle label="PKCE" hint="Proves the same app started the flow" checked={pkce} onChange={setPkce} />
      <Toggle label="state" hint="Ties the callback to this browser" checked={state} onChange={setState} />
      <div className="text-[0.95rem]"><p className="font-semibold">code_verifier</p><p className="break-all font-mono text-[0.8rem]">{verifier}</p><p className="mt-2 font-semibold">code_challenge = BASE64URL(SHA256(verifier))</p><p className="break-all font-mono text-[0.8rem]">{challengeFor(verifier)}</p><button className="btn btn-sm mt-3" onClick={() => setVerifier(randomToken())}>New verifier</button></div>
    </>}>
      <Verdict ok={r.outcome !== 'breach'} title={r.outcome === 'success' ? 'Login succeeded' : r.outcome === 'blocked' ? 'Attack blocked' : 'Attack succeeded'}>{r.summary}</Verdict>
      <ol className="space-y-2">{r.steps.map((s, i) => <li key={i} className={cx('rounded-r-md border-l-[5px] bg-card py-2 pl-3 pr-3', tone[s.status])}><p className="leading-snug"><b>{i + 1}. {s.title}</b> <span className="text-mute">{s.from} to {s.to}</span></p><p className="text-[0.95rem] text-mute [overflow-wrap:anywhere]">{s.detail}</p></li>)}</ol>
    </Tool>
  )
}

export function RefreshTool() {
  const [f, setF] = useState(newFamily)
  const [stolen, setStolen] = useState<number | null>(null)
  return (
    <Tool title="Refresh token rotation" intro="Every refresh returns a new refresh token and retires the old one. Steal one and see what happens." controls={
      <div className="grid gap-2">
        <button className="btn btn-act" onClick={() => setF(spendRefresh(f, f.current, 'App'))} disabled={f.revoked}>App refreshes</button>
        <button className="btn" onClick={() => { setStolen(f.current); setF({ ...f, log: [...f.log, `A thief copies RT${f.current}`] }) }} disabled={f.revoked || stolen !== null}>Thief copies the current token</button>
        <button className="btn" onClick={() => setF(spendRefresh(f, stolen!, 'Thief'))} disabled={stolen === null || f.revoked}>Thief uses {stolen === null ? 'it' : `RT${stolen}`}</button>
        <button className="btn" onClick={() => { setF(newFamily()); setStolen(null) }}>Start over</button>
      </div>}>
      <Verdict ok={!f.revoked} title={f.revoked ? 'Family revoked, everyone signs in again' : `Current token: RT${f.current}`}>{f.revoked ? 'The server cannot tell which side is the thief, so it stops both.' : 'Copy the token, let either side refresh, then let the other side try.'}</Verdict>
      <ol className="list-decimal space-y-1 pl-6">{f.log.map((l, i) => <li key={i}>{l}</li>)}</ol>
    </Tool>
  )
}

const PEOPLE: Record<string, { name: string; role: Role; region: string }> = {
  usr_ana: { name: 'Ana, customer, owns the order', role: 'customer', region: 'PT' }, usr_rui: { name: 'Rui, customer', role: 'customer', region: 'PT' },
  usr_sofia: { name: 'Sofia, support in PT', role: 'support', region: 'PT' }, usr_kwame: { name: 'Kwame, support in MZ', role: 'support', region: 'MZ' },
  usr_admin: { name: 'Store admin in PT', role: 'admin', region: 'PT' },
}
export function PolicyTool() {
  const [who, setWho] = useState('usr_ana')
  const [action, setAction] = useState<Action>('read')
  const [amount, setAmount] = useState(120)
  const [hour, setHour] = useState(14)
  const [mfa, setMfa] = useState(false)
  const s = { id: who, role: PEOPLE[who].role, region: PEOPLE[who].region, mfa }
  const o: Order = { id: 'ord_1001', owner: 'usr_ana', region: 'PT', amount, acl: { usr_ana: ['read'], usr_rui: ['read'], usr_sofia: ['read', 'update'] } }
  const d = [rbac(s, action), abac(s, action, o, { hour }), acl(s, action, o)]
  return (
    <Tool title="Policy tester" intro="One request, three authorization models. Order ord_1001 belongs to Ana, in region PT, and she shared it with Rui." controls={<>
      <label className="block"><span className="mb-1 block font-semibold">Who</span><select className="field" value={who} onChange={(e) => setWho(e.target.value)}>{Object.entries(PEOPLE).map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}</select></label>
      <Choice label="Action on the order" value={action} onChange={setAction} options={(['read', 'update', 'refund', 'delete'] as const).map((id) => ({ id, label: id }))} />
      <Slider label="Order amount" unit=" €" value={amount} min={10} max={500} step={10} onChange={setAmount} />
      <Slider label="Time of day" unit=":00" value={hour} min={0} max={23} onChange={setHour} />
      <Toggle label="Signed in with MFA" checked={mfa} onChange={setMfa} />
    </>}>
      {d.map((x) => <Verdict key={x.model} ok={x.allow} title={`${x.model}: ${x.allow ? 'allow' : 'deny'}`}><span className="[overflow-wrap:anywhere]">{x.why}</span></Verdict>)}
      <p className="text-mute">Only ABAC reads the amount, the hour and MFA. Only ACL knows that Ana shared the order. That is why real systems combine them.</p>
    </Tool>
  )
}
