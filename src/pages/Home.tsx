import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { Check, SendHorizontal } from 'lucide-react'
import { sha256, utf8 } from '../engine/crypto.ts'
import { send, type ApiResponse } from '../engine/api.ts'
import { createStore } from '../engine/store.ts'
import { EXERCISES, MODULES, PARTS } from '../lib/content.ts'
import { GLOSSARY } from '../content/glossary.ts'
import { LABS } from '../labs/widgets.tsx'
import { resetProgress, useProgress } from '../lib/store.ts'
import { Method, cx } from '../components/ui.tsx'

/** Bars come from the hash of the request, so each request has its own barcode. */
function Barcode({ text }: { text: string }) {
  const bits = [...sha256(utf8(text))].slice(0, 22).flatMap((b) => [1 + (b & 3), 1 + ((b >> 3) & 1)])
  let x = 0
  const total = bits.reduce((a, b) => a + b, 0)
  return <svg viewBox={`0 0 ${total} 12`} preserveAspectRatio="none" className="h-12 w-full" aria-hidden>{bits.map((w, i) => { const r = i % 2 ? null : <rect key={i} x={x} width={w} height="12" fill="currentColor" />; x += w; return r })}</svg>
}

const SAMPLES: { ask: string; method: string; url: string; headers: Record<string, string>; body: string; why: string }[] = [
  { ask: 'Get a kettle', method: 'GET', url: '/v1/products/prd_1', headers: { Accept: 'application/json' }, body: '', why: 'A contract kept: status, caching rules and data, all predictable.' },
  { ask: 'Order without signing in', method: 'POST', url: '/v1/orders', headers: { 'Content-Type': 'application/json' }, body: '{"items":[{"productId":"prd_1","quantity":1}]}', why: 'Refused, with a reason a program can act on.' },
  { ask: 'Read someone else\'s order', method: 'GET', url: '/v1/orders/ord_1002', headers: { Authorization: 'Bearer demo-ana' }, body: '', why: 'Ana is signed in, but this is Rui\'s order. The API does not even admit it exists.' },
]

function Waybill() {
  const store = useRef(createStore())
  const [i, setI] = useState(0)
  const [res, setRes] = useState<ApiResponse | null>(null)
  const s = SAMPLES[i]
  const pick = (n: number) => { setI(n); setRes(null) }
  return (
    <div>
      <div className="rounded-lg border-2 border-ink bg-card">
        <div className="flex items-stretch border-b-2 border-ink">
          <div className="grid w-24 shrink-0 place-items-center border-r-2 border-ink sm:w-28"><Method m={s.method} /></div>
          <div className="min-w-0 px-4 py-2.5"><p className="text-sm text-mute">Deliver to</p><p className="font-mono text-[0.95rem] font-semibold [overflow-wrap:anywhere]">{s.url}</p></div>
        </div>
        <div className="grid grid-cols-[1fr_6.5rem] gap-4 px-4 py-3 sm:grid-cols-[1fr_9rem]">
          <div className="min-w-0"><p className="text-sm text-mute">Handling instructions</p>{Object.entries(s.headers).map(([k, v]) => <p key={k} className="font-mono text-[0.84rem] [overflow-wrap:anywhere]">{k}: {v}</p>)}<p className="mt-2 text-sm text-mute">Contents</p><p className="font-mono text-[0.84rem] [overflow-wrap:anywhere]">{s.body || 'empty'}</p></div>
          <Barcode text={s.method + s.url + s.body} />
        </div>
        <div className="perf p-4" aria-live="polite">
          {res ? (
            <div className="print-in" key={i}>
              <p className={cx('font-display text-3xl font-extrabold', res.status < 400 ? 'text-get' : 'text-del')}>{res.status} {res.reason}</p>
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[0.82rem] leading-relaxed [overflow-wrap:anywhere]" tabIndex={0}>{JSON.stringify(res.body, null, 2)}</pre>
              <p className="mt-2">{s.why}</p>
            </div>
          ) : <button className="btn btn-act w-full" onClick={() => setRes(send(store.current, s))}><SendHorizontal size={18} /> Send this request</button>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Choose a request">{SAMPLES.map((x, n) => <button key={x.ask} aria-pressed={n === i} onClick={() => pick(n)} className={cx('btn btn-sm', n === i && '!border-ink !bg-sunk')}>{x.ask}</button>)}</div>
    </div>
  )
}

export default function Home() {
  const p = useProgress()
  const done = MODULES.filter((m) => p.done[m.slug]).length
  const next = MODULES.find((m) => m.slug === p.last && !p.done[m.slug]) ?? MODULES.find((m) => !p.done[m.slug]) ?? MODULES[0]
  const started = done > 0 || p.last !== null
  return (
    <div className="px-5 sm:px-8">
      <section className="mx-auto grid max-w-6xl items-center gap-10 py-10 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:py-20">
        <div>
          <h1 className="text-[clamp(2.6rem,5.2vw,4.15rem)] font-extrabold leading-[0.98] tracking-[-0.03em]">Every request is a parcel. Design the label.</h1>
          <p className="mt-6 max-w-[54ch] text-xl leading-normal">Learn API design by running one shop, Baobab, from its first contract to its last security review. Every module has something to operate and a real problem to solve.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to={`/m/${next.slug}`} className="btn btn-act min-h-12 px-6 text-lg">{started ? `Continue: ${next.title}` : 'Start module 1'}</Link>
            <Link to="/lab/api" className="btn min-h-12 px-6 text-lg">Open the playground</Link>
          </div>
        </div>
        <Waybill />
      </section>

      <section className="mx-auto max-w-6xl border-t-2 border-ink py-10" aria-labelledby="course">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3"><h2 id="course" className="text-4xl">The course</h2><p className="text-mute">{done} of {MODULES.length} modules done{started && <>. <button className="link" onClick={() => confirm('Erase your progress, quiz scores and solved exercises?') && resetProgress()}>Reset progress</button></>}</p></div>
        <div className="mt-2 h-2 bg-sunk" role="progressbar" aria-label="Course progress" aria-valuenow={done} aria-valuemin={0} aria-valuemax={MODULES.length}><div className="h-full bg-tape" style={{ width: `${(done / MODULES.length) * 100}%` }} /></div>
        {PARTS.map((part) => (
          <div key={part.n} className="grid gap-x-10 gap-y-3 border-b-[1.5px] border-line py-8 md:grid-cols-[17rem_1fr]">
            <div><h3 className="text-2xl">{part.title}</h3><p className="mt-2 max-w-[40ch] text-mute">{part.about}</p></div>
            <ol className="grid gap-x-8 sm:grid-cols-2">
              {MODULES.filter((m) => m.part === part.n).map((m) => (
                <li key={m.slug}><Link to={`/m/${m.slug}`} className="group flex min-h-12 items-baseline gap-3 py-2 leading-snug"><span className="w-6 shrink-0 text-right tabular-nums text-mute">{p.done[m.slug] ? <Check size={18} strokeWidth={3} className="ml-auto translate-y-0.5 text-get" aria-label="Done" /> : m.n}</span><span className="font-semibold decoration-tape decoration-[3px] underline-offset-4 group-hover:underline">{m.title}</span></Link></li>
              ))}
            </ol>
          </div>
        ))}
      </section>

      <section className="mx-auto max-w-6xl pb-16" aria-labelledby="practice">
        <h2 id="practice" className="text-4xl">Practice</h2>
        <ul className="mt-5 grid gap-x-10 sm:grid-cols-2">
          {[...LABS.map((l) => ({ to: `/lab/${l.id}`, t: l.title, d: l.about })), { to: '/exercises', t: `${EXERCISES.length} exercises`, d: 'Write requests, policies and schemas, and have them checked.' }, { to: '/glossary', t: `${GLOSSARY.length} glossary terms`, d: 'Short definitions, linked to the module that explains them.' }].map((x) => <li key={x.to} className="border-t-[1.5px] border-line"><Link to={x.to} className="group block py-4"><b className="text-lg decoration-tape decoration-[3px] underline-offset-4 group-hover:underline">{x.t}</b><span className="block text-mute">{x.d}</span></Link></li>)}
        </ul>
      </section>
    </div>
  )
}
