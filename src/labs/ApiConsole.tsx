import { useRef, useState } from 'react'
import { SendHorizontal } from 'lucide-react'
import { QUOTA, send, type ApiResponse } from '../engine/api.ts'
import { SDL } from '../engine/graphql.ts'
import { createStore } from '../engine/store.ts'
import { Code, cx } from '../components/ui.tsx'

type Preset = { name: string; method: string; url: string; headers: string; body?: string; learn: string }
const J = 'Content-Type: application/json'
const ANA = 'Authorization: Bearer demo-ana'
const ADMIN = 'Authorization: Bearer demo-admin'
const ORDER = '{\n  "items": [{ "productId": "prd_1", "quantity": 2 }]\n}'
export const REST: Record<string, Preset[]> = {
  read: [
    { name: 'Get one product', method: 'GET', url: '/v1/products/prd_1', headers: 'Accept: application/json', learn: 'Note the ETag. You will send it back in the next request.' },
    { name: 'Get it again, cached', method: 'GET', url: '/v1/products/prd_1', headers: 'If-None-Match: "prd_1-v1"', learn: '304 has no body: the client reuses its copy.' },
    { name: 'Unsupported method', method: 'DELETE', url: '/v1/products', headers: ADMIN, learn: 'A 405 must list the supported methods in Allow.' },
    { name: 'Ask what is allowed', method: 'OPTIONS', url: '/v1/products/prd_1', headers: '', learn: 'OPTIONS describes the resource without touching it.' },
  ],
  lists: [
    { name: 'Filter and sort', method: 'GET', url: '/v1/products?category=kitchen&sort=-priceCents&limit=3', headers: '', learn: 'Copy nextCursor into &cursor= to get the next page, or follow the Link header.' },
    { name: 'Sparse fields', method: 'GET', url: '/v1/products?fields=id,name&limit=4', headers: '', learn: 'Smaller payload, same resource.' },
    { name: 'Misspelled filter', method: 'GET', url: '/v1/products?categry=kitchen', headers: '', learn: 'Ignoring the typo would silently return every product. Rejecting it is kinder.' },
  ],
  errors: [
    { name: 'Invalid order', method: 'POST', url: '/v1/orders', headers: `${ANA}\n${J}\nIdempotency-Key: demo-bad`, body: '{\n  "items": [{ "productId": "prd_999", "quantity": 0 }]\n}', learn: 'Every problem at once, each with a JSON pointer to the field.' },
    { name: 'No token', method: 'GET', url: '/v1/orders', headers: '', learn: '401 means "I do not know who you are" and must carry WWW-Authenticate.' },
    { name: 'Wrong scope', method: 'POST', url: '/v1/products', headers: `${ANA}\n${J}`, body: '{ "name": "Fake", "category": "x", "priceCents": 1, "stock": 1 }', learn: '403 means "I know you, and no".' },
    { name: 'Out of stock', method: 'POST', url: '/v1/orders', headers: `${ANA}\n${J}\nIdempotency-Key: demo-stock`, body: '{ "items": [{ "productId": "prd_3", "quantity": 1 }] }', learn: 'The request is valid but conflicts with current state: 409.' },
  ],
  orders: [
    { name: 'Place an order', method: 'POST', url: '/v1/orders', headers: `${ANA}\n${J}\nIdempotency-Key: 7d1f-a`, body: ORDER, learn: 'Send it twice. The second answer is replayed and stock drops only once.' },
    { name: 'Same key, other body', method: 'POST', url: '/v1/orders', headers: `${ANA}\n${J}\nIdempotency-Key: 7d1f-a`, body: '{ "items": [{ "productId": "prd_2", "quantity": 1 }] }', learn: 'Run "Place an order" first. Reusing the key for something else is a client bug: 422.' },
    { name: 'Update safely', method: 'PATCH', url: '/v1/products/prd_1', headers: `${ADMIN}\nContent-Type: application/merge-patch+json\nIf-Match: "prd_1-v1"`, body: '{ "priceCents": 2990 }', learn: 'Send it twice: the second time your ETag is stale, so you get 412 instead of overwriting.' },
    { name: 'Cancel an order', method: 'POST', url: '/v1/orders/ord_1001/cancellation', headers: ANA, learn: 'Send it twice: the second gives 409, because only pending orders can be cancelled.' },
  ],
  access: [
    { name: 'My order', method: 'GET', url: '/v1/orders/ord_1001', headers: ANA, learn: 'Ana owns this order.' },
    { name: 'Someone else\'s order', method: 'GET', url: '/v1/orders/ord_1002', headers: ANA, learn: 'This is the BOLA test. 404 avoids confirming that the id exists.' },
    { name: 'Browse freely', method: 'GET', url: '/v1/products?limit=1', headers: '', learn: `Press Send more than ${QUOTA.limit} times in ${QUOTA.windowMs / 1000} s and watch RateLimit fall to 429.` },
  ],
}
const ALL = Object.values(REST).flat()
const parseHeaders = (s: string) => Object.fromEntries(s.split('\n').filter((l) => l.includes(':')).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]))

export function StatusLine({ r }: { r: ApiResponse }) {
  return <p className={cx('font-mono text-lg font-bold', r.status < 400 ? 'text-get' : 'text-del')}>{r.status} {r.reason}</p>
}

export function RestConsole({ arg }: { arg?: string }) {
  const presets = (arg && REST[arg]) || ALL
  const store = useRef(createStore())
  const [p, setP] = useState(presets[0])
  const [req, setReq] = useState({ method: p.method, url: p.url, headers: p.headers, body: p.body ?? '' })
  const [res, setRes] = useState<ApiResponse | null>(null)
  const [count, setCount] = useState(0)
  const choose = (n: string) => { const x = presets.find((y) => y.name === n)!; setP(x); setReq({ method: x.method, url: x.url, headers: x.headers, body: x.body ?? '' }); setRes(null) }
  const go = () => { setRes(send(store.current, { ...req, headers: parseHeaders(req.headers) })); setCount(count + 1) }
  const set = (k: keyof typeof req) => (e: { target: { value: string } }) => setReq({ ...req, [k]: e.target.value })
  return (
    <section className="panel my-6 overflow-hidden" aria-label="API console">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-line px-4 py-3 sm:px-5">
        <h3 className="text-xl">Baobab API console</h3>
        <label className="flex w-full items-center gap-2 sm:w-auto"><span className="shrink-0 font-semibold">Example</span><select className="field sm:w-64" value={p.name} onChange={(e) => choose(e.target.value)}>{presets.map((x) => <option key={x.name}>{x.name}</option>)}</select></label>
      </header>
      <form onSubmit={(e) => { e.preventDefault(); go() }} className="grid lg:grid-cols-2">
        <div className="min-w-0 space-y-3 p-4 sm:p-5">
          <div className="flex gap-2">
            <select aria-label="Method" className="field field-code !w-[7.2rem] shrink-0 font-bold" value={req.method} onChange={set('method')}>{['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].map((m) => <option key={m}>{m}</option>)}</select>
            <input aria-label="Path" className="field field-code min-w-0" spellCheck={false} autoCapitalize="off" value={req.url} onChange={set('url')} />
          </div>
          <label className="block"><span className="mb-1 block font-semibold">Headers</span><textarea className="field field-code" rows={3} spellCheck={false} value={req.headers} onChange={set('headers')} /></label>
          <label className="block"><span className="mb-1 block font-semibold">Body</span><textarea className="field field-code" rows={4} spellCheck={false} value={req.body} onChange={set('body')} /></label>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn btn-act"><SendHorizontal size={18} /> Send</button>
            <button type="button" className="btn" onClick={() => { store.current = createStore(); setRes(null); setCount(0) }}>Reset data</button>
          </div>
        </div>
        <div className="min-w-0 border-t-[2.5px] border-dashed border-edge bg-paper/60 p-4 sm:p-5 lg:border-l-[2.5px] lg:border-t-0" aria-live="polite">
          {res ? (
            <div key={count} className="print-in space-y-3">
              <StatusLine r={res} />
              <dl className="space-y-0.5 font-mono text-[0.84rem] leading-relaxed">{Object.entries(res.headers).map(([k, v]) => <div key={k} className="[overflow-wrap:anywhere]"><dt className="inline font-bold">{k}: </dt><dd className="inline text-mute">{v}</dd></div>)}</dl>
              {res.body !== undefined ? <Code lang="json" code={JSON.stringify(res.body, null, 2)} className="max-h-96 rounded-lg" /> : <p className="text-mute">No body.</p>}
              {p.url === req.url && <p className="max-w-[60ch]">{p.learn}</p>}
            </div>
          ) : <p className="text-mute">Press Send to see the response. Tokens you can use: <code className="icode">demo-ana</code>, <code className="icode">demo-rui</code> (read only), <code className="icode">demo-admin</code>.</p>}
        </div>
      </form>
    </section>
  )
}

const GQL: { name: string; q: string; learn: string }[] = [
  { name: 'Product page in one trip', q: '{\n  product(id: "prd_1") {\n    name\n    priceCents\n    reviews(first: 5) {\n      rating\n      author { name }\n    }\n  }\n}', learn: 'With REST this page would need the product, its reviews and each author.' },
  { name: 'N+1 trap', q: '{\n  products(first: 20) {\n    name\n    reviews(first: 5) {\n      body\n      author { name }\n    }\n  }\n}', learn: 'Compare the two database read counts. Batching with a DataLoader is what closes the gap.' },
  { name: 'Too expensive', q: '{\n  products(first: 50) {\n    reviews(first: 50) { body }\n  }\n}', learn: 'The cost is computed before execution, so a hostile query costs almost nothing.' },
  { name: 'Partial failure', q: '{\n  products(first: 2) { name }\n  me { name orders { status } }\n}', learn: 'Without a token, me is null and errors explains why, while products still arrives. The HTTP status is 200.' },
  { name: 'Mutation with a user error', q: 'mutation {\n  addReview(input: {\n    productId: "prd_1", rating: 9, body: "Great"\n  }) {\n    review { id rating }\n    userErrors { field message }\n  }\n}', learn: 'Expected mistakes are data the client can render. Change the rating to 5 and run it again.' },
]
export function GraphqlConsole() {
  const store = useRef(createStore())
  const [p, setP] = useState(GQL[0])
  const [q, setQ] = useState(p.q)
  const [vars, setVars] = useState('{}')
  const [auth, setAuth] = useState('demo-ana')
  const [res, setRes] = useState<ApiResponse | null>(null)
  const [bad, setBad] = useState('')
  const go = () => {
    let variables: unknown
    try { variables = JSON.parse(vars || '{}'); setBad('') } catch { setBad('Variables must be valid JSON.'); return }
    // Each run gets a fresh quota window: the lesson here is query cost, not request counts.
    setRes(send(store.current, { method: 'POST', url: '/v1/graphql', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify({ query: q, variables }) }))
    store.current.usage.clear()
  }
  const s = res?.stats
  return (
    <section className="panel my-6 overflow-hidden" aria-label="GraphQL console">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-line px-4 py-3 sm:px-5">
        <h3 className="text-xl">GraphQL console</h3>
        <label className="flex w-full items-center gap-2 sm:w-auto"><span className="shrink-0 font-semibold">Example</span><select className="field sm:w-64" value={p.name} onChange={(e) => { const x = GQL.find((g) => g.name === e.target.value)!; setP(x); setQ(x.q); setRes(null); setAuth(x.name === 'Partial failure' ? '' : 'demo-ana') }}>{GQL.map((x) => <option key={x.name}>{x.name}</option>)}</select></label>
      </header>
      <div className="grid lg:grid-cols-2">
        <div className="min-w-0 space-y-3 p-4 sm:p-5">
          <label className="block"><span className="mb-1 block font-semibold">Operation</span><textarea className="field field-code" rows={12} spellCheck={false} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) go() }} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className="mb-1 block font-semibold">Variables</span><input className="field field-code" value={vars} onChange={(e) => setVars(e.target.value)} />{bad && <span role="alert" className="text-del">{bad}</span>}</label>
            <label><span className="mb-1 block font-semibold">Caller</span><select className="field" value={auth} onChange={(e) => setAuth(e.target.value)}><option value="">Nobody signed in</option><option value="demo-ana">Ana</option><option value="demo-rui">Rui</option></select></label>
          </div>
          <button className="btn btn-act" onClick={go}><SendHorizontal size={18} /> Run</button>
          <details><summary className="py-2 font-semibold">Show the schema</summary><Code lang="graphql" code={SDL} className="max-h-80 rounded-lg" /></details>
        </div>
        <div className="min-w-0 space-y-3 border-t-[2.5px] border-dashed border-edge bg-paper/60 p-4 sm:p-5 lg:border-l-[2.5px] lg:border-t-0" aria-live="polite">
          {res ? <>
            <StatusLine r={res} />
            {s && <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">{([['Depth', s.depth], ['Cost', s.cost], ['DB reads, naive', s.naiveReads], ['DB reads, batched', s.batchedReads]] as const).map(([k, v]) => <div key={k}><dt className="text-[0.9rem] leading-tight text-mute">{k}</dt><dd className="text-xl font-bold tabular-nums">{v}</dd></div>)}</dl>}
            <Code lang="json" code={JSON.stringify(res.body, null, 2)} className="max-h-96 rounded-lg" />
            <p>{p.learn}</p>
          </> : <p className="text-mute">Run the operation to see its data, cost and database reads.</p>}
        </div>
      </div>
    </section>
  )
}
