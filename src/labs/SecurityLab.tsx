import { useState } from 'react'
import { ALGORITHMS, decide, peak, traffic, type Algorithm, type Pattern } from '../engine/limiter.ts'
import { cors, csrf, searchProducts, xss, type CsrfSetup } from '../engine/websec.ts'
import { CheckList, Choice, Code, Slider, Toggle, Tool, Verdict, cx } from '../components/ui.tsx'

export function LimiterTool() {
  const [alg, setAlg] = useState<Algorithm>('fixed')
  const [pattern, setPattern] = useState<Pattern>('edge')
  const [limit, setLimit] = useState(10)
  const W = 60_000
  const a = traffic(pattern, W)
  const ok = decide(alg, a, limit, W)
  const top = peak(a, ok, W)
  return (
    <Tool title="Rate limiter" intro="Send traffic through four algorithms. Each dot is one request, over three minutes." controls={<>
      <Choice label="Algorithm" value={alg} onChange={setAlg} options={ALGORITHMS.map((x) => ({ id: x.id, label: x.name }))} />
      <Choice label="Traffic" value={pattern} onChange={setPattern} options={[{ id: 'steady', label: 'Steady' }, { id: 'edge', label: 'Around a window edge' }, { id: 'burst', label: 'Bursts' }]} />
      <Slider label="Limit per minute" value={limit} min={2} max={20} onChange={setLimit} />
    </>}>
      <Verdict ok={top <= limit} title={`Up to ${top} accepted within one minute, limit ${limit}`}>{ALGORITHMS.find((x) => x.id === alg)!.note}</Verdict>
      <div role="img" aria-label={`${ok.filter(Boolean).length} accepted, ${ok.filter((x) => !x).length} rejected`} className="relative h-36 rounded-md border-[1.5px] border-line bg-card">
        {[1, 2].map((m) => <span key={m} className="absolute inset-y-0 border-l-2 border-dashed border-edge" style={{ left: `${(m / 3) * 100}%` }} />)}
        {a.map((t, i) => {
          // Requests in the same 3 s slot stack up (accepted) or down (rejected).
          const slot = Math.floor(t / 3000)
          const n = a.slice(0, i).filter((x, j) => Math.floor(x / 3000) === slot && ok[j] === ok[i]).length
          return <span key={i} className={cx('absolute size-[7px] -translate-x-1/2 rounded-full', ok[i] ? 'bg-get' : 'bg-del')} style={{ left: `${1 + ((slot + 0.5) / 60) * 98}%`, [ok[i] ? 'bottom' : 'top']: `calc(50% + ${3 + n * 8}px)` }} />
        })}
        <span className="absolute inset-x-0 top-1/2 border-t-[1.5px] border-line" />
      </div>
      <p className="flex justify-between text-[0.92rem] text-mute"><span>0:00</span><span>1:00</span><span>2:00</span><span>3:00</span></p>
      <p><b className="text-get">{ok.filter(Boolean).length} accepted</b> above the line, <b className="text-del">{ok.filter((x) => !x).length} answered with 429</b> below it.</p>
    </Tool>
  )
}

export function CorsTool() {
  const [method, setMethod] = useState('POST')
  const [ct, setCt] = useState('application/json')
  const [auth, setAuth] = useState(false)
  const [cred, setCred] = useState(true)
  const [p, setP] = useState({ origins: '*', methods: 'GET, POST', headers: 'content-type', credentials: true })
  const r = cors({ pageOrigin: 'https://shop.baobab.example', apiOrigin: 'https://api.baobab.example', method, contentType: method === 'GET' ? '' : ct, headers: auth ? ['authorization'] : [], credentials: cred }, p)
  return (
    <Tool title="CORS simulator" intro="A page on shop.baobab.example calls api.baobab.example. Change the server's answer until the browser accepts it." controls={<>
      <Choice label="Request method" value={method} onChange={setMethod} options={['GET', 'POST', 'DELETE'].map((id) => ({ id, label: id }))} />
      {method !== 'GET' && <Choice label="Body type" value={ct} onChange={setCt} options={[{ id: 'application/json', label: 'JSON' }, { id: 'text/plain', label: 'Plain text' }]} />}
      <Toggle label="Sends an Authorization header" checked={auth} onChange={setAuth} />
      <Toggle label="Sends cookies" checked={cred} onChange={setCred} />
      <hr className="border-line" />
      {([['origins', 'Allow-Origin'], ['methods', 'Allow-Methods'], ['headers', 'Allow-Headers']] as const).map(([k, l]) => <label key={k} className="block"><span className="mb-1 block font-semibold">Access-Control-{l}</span><input className="field field-code" spellCheck={false} value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })} /></label>)}
      <Toggle label="Allow-Credentials: true" checked={p.credentials} onChange={(credentials) => setP({ ...p, credentials })} />
    </>}>
      <Verdict ok={r.readable} title={r.readable ? 'The page can read the response' : 'The browser blocks the page'}>{r.preflight ? (r.readable ? 'An OPTIONS preflight ran first and passed.' : 'The preflight failed, so the real request was never sent.') : r.readable ? 'A simple request: no preflight needed.' : 'No preflight was needed, so the server already executed the request. Only the reading was blocked.'}</Verdict>
      <CheckList items={r.checks} />
      <p className="text-mute">Try to make it work with cookies: list <code className="icode">https://shop.baobab.example</code> exactly. Then remember that curl ignores all of this. CORS protects users in browsers, it does not protect your server.</p>
    </Tool>
  )
}

export function SqliTool() {
  const [input, setInput] = useState('Kettle')
  const [safe, setSafe] = useState(false)
  const r = searchProducts(input, safe)
  const leaked = r.rows.length > 1 || r.rows.flat().some((x) => x.includes('argon2'))
  return (
    <Tool title="SQL injection" intro="A product search backed by a small in-memory SQL engine. Nothing leaves this page." controls={<>
      <label className="block"><span className="mb-1 block font-semibold">Search for a product</span><input className="field field-code" spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} /></label>
      <div className="flex flex-col gap-2">{[['Normal search', 'Kettle'], ['Name with an apostrophe', "O'Brien mug"], ['Always true', "' OR 1=1 --"], ['Read another table', "' UNION SELECT email, password_hash FROM users --"]].map(([l, v]) => <button key={l} className="btn btn-sm" onClick={() => setInput(v)}>{l}</button>)}</div>
      <Toggle label="Use a parameterised query" checked={safe} onChange={setSafe} />
    </>}>
      <Code lang="sql" code={r.sql + (r.params.length ? `\n-- $1 = ${JSON.stringify(r.params[0])}` : '')} className="whitespace-pre-wrap rounded-lg" />
      <Verdict ok={!leaked && !r.error} title={r.error ? `Database error: ${r.error}` : leaked ? 'Data leaked' : `${r.rows.length} ${r.rows.length === 1 ? 'row' : 'rows'}`}>{r.error ? 'Even an honest user can break this query. If the message reaches the client, it also helps an attacker.' : leaked ? 'The input closed the string and became part of the SQL.' : safe ? 'The value travels apart from the SQL text, so it can only be compared.' : 'This input is harmless. The code is still vulnerable.'}</Verdict>
      {r.rows.length > 0 && <div className="overflow-x-auto"><table className="w-full font-mono text-[0.88rem]"><tbody>{r.rows.map((x, i) => <tr key={i} className="border-b border-line">{x.map((c, j) => <td key={j} className="py-1.5 pr-4">{c}</td>)}</tr>)}</tbody></table></div>}
    </Tool>
  )
}

export function CsrfTool() {
  const [o, set] = useState<CsrfSetup>({ auth: 'cookie', sameSite: 'None', token: false, originCheck: false, attack: 'form-post' })
  const r = csrf(o)
  return (
    <Tool title="CSRF" intro="The victim is signed in to the shop and opens evil.example, which tries to change their delivery address." controls={<>
      <Choice label="Attack" value={o.attack} onChange={(attack) => set({ ...o, attack })} options={[{ id: 'form-post', label: 'Hidden form, POST' }, { id: 'get-link', label: 'Link, GET' }]} />
      <Choice label="How the API identifies the user" value={o.auth} onChange={(auth) => set({ ...o, auth })} options={[{ id: 'cookie', label: 'Session cookie' }, { id: 'bearer', label: 'Authorization header' }]} />
      {o.auth === 'cookie' && <Choice label="SameSite" value={o.sameSite} onChange={(sameSite) => set({ ...o, sameSite })} options={(['None', 'Lax', 'Strict'] as const).map((id) => ({ id, label: id }))} />}
      <Toggle label="Require a CSRF token" checked={o.token} onChange={(token) => set({ ...o, token })} />
      <Toggle label="Check the Origin header" checked={o.originCheck} onChange={(originCheck) => set({ ...o, originCheck })} />
    </>}>
      <Verdict ok={!r.breached} title={r.breached ? 'The address was changed' : 'The attack failed'}>{r.why}</Verdict>
      <Code lang="http" className="whitespace-pre-wrap rounded-lg" code={o.attack === 'form-post' ? `POST /account/address HTTP/1.1\nHost: api.baobab.example\nOrigin: https://evil.example\n${o.auth === 'cookie' && o.sameSite === 'None' ? 'Cookie: session=victim' : '# no credentials attached'}\nContent-Type: application/x-www-form-urlencoded\n\nstreet=Attacker+Road+1` : `GET /account/address/change?street=Attacker+Road+1 HTTP/1.1\nHost: api.baobab.example\n${o.auth === 'cookie' && o.sameSite !== 'Strict' ? 'Cookie: session=victim' : '# no credentials attached'}`} />
    </Tool>
  )
}

export function XssTool() {
  const [input, setInput] = useState('<img src=x onerror="steal(document.cookie)">')
  const [encode, setEncode] = useState(false)
  const [csp, setCsp] = useState(false)
  const [httpOnly, setHttpOnly] = useState(false)
  const r = xss(input, { encode, csp, httpOnly })
  return (
    <Tool title="Stored XSS" intro="A shopper posts a review and the product page shows it to everyone. The payload is analysed here, never executed." controls={<>
      <label className="block"><span className="mb-1 block font-semibold">Review text</span><textarea className="field field-code" rows={3} spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} /></label>
      <div className="flex flex-wrap gap-2">{[['Image', '<img src=x onerror="steal(document.cookie)">'], ['Script', '<script>steal(document.cookie)</script>'], ['Link', '<a href="javascript:steal()">Free gift</a>'], ['Honest', 'Boils fast & looks great, 5 < 6!']].map(([l, v]) => <button key={l} className="btn btn-sm" onClick={() => setInput(v)}>{l}</button>)}</div>
      <Toggle label="Encode on output" hint="What React does for text" checked={encode} onChange={setEncode} />
      <Toggle label="Content-Security-Policy" hint="script-src 'self'" checked={csp} onChange={setCsp} />
      <Toggle label="HttpOnly session cookie" checked={httpOnly} onChange={setHttpOnly} />
    </>}>
      <Verdict ok={!r.runs} title={r.runs ? 'The script runs for every visitor' : 'Nothing runs'}>{r.why}</Verdict>
      <p className="font-semibold">HTML the server sends</p>
      <Code lang="text" code={r.html} className="whitespace-pre-wrap rounded-lg" />
    </Tool>
  )
}
