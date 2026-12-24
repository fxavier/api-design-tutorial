import { useState } from 'react'
import { encodeProduct, realtimeCost, route, transmit, HEADERS, RTO, type Binding, type ExchangeType, type Transport } from '../engine/protocols.ts'
import { Choice, Slider, Toggle, Tool, Verdict, cx } from '../components/ui.tsx'

export function TransportTool() {
  const [mode, setMode] = useState<Transport>('tcp')
  const [loss, setLoss] = useState(15)
  const [seed, setSeed] = useState(4)
  const ps = transmit(mode, 16, loss, seed)
  const end = Math.max(320, ...ps.map((p) => p.delivered ?? 0)) + 20
  const got = ps.filter((p) => p.delivered !== null)
  const waiting = ps.filter((p) => p.delivered !== null && p.delivered > p.arrived!).length
  return (
    <Tool title="Packet loss race" intro="Sixteen packets carrying two parallel API responses, one packet every 10 ms. The same first transmissions are lost in each mode." controls={<>
      <Choice label="Transport" value={mode} onChange={setMode} options={[{ id: 'tcp', label: 'TCP' }, { id: 'udp', label: 'Raw UDP' }, { id: 'quic', label: 'QUIC' }]} />
      <Slider label="Packet loss" unit="%" value={loss} min={0} max={40} onChange={setLoss} />
      <button className="btn" onClick={() => setSeed(seed + 1)}>Lose different packets</button>
      <p className="text-[0.95rem] text-mute">Simplified model: 25 ms one way and a fixed {RTO} ms retransmission timer. Real stacks usually recover faster with fast retransmit.</p>
    </>}>
      <dl className="grid grid-cols-3 gap-3">{[['Delivered', `${got.length} of 16`], ['Last one usable at', `${Math.max(0, ...got.map((p) => p.delivered!))} ms`], ['Arrived but held back', String(waiting)]].map(([k, v]) => <div key={k}><dt className="text-[0.9rem] leading-tight text-mute">{k}</dt><dd className="text-xl font-bold">{v}</dd></div>)}</dl>
      <ol className="space-y-1" aria-label="Packets">
        {ps.map((p) => (
          <li key={p.n} className="flex items-center gap-2 text-[0.82rem]">
            <span className="w-20 shrink-0 tabular-nums">{p.n}, resp. {p.stream ? 'B' : 'A'}</span>
            <span className="relative h-4 flex-1 rounded-sm bg-sunk">
              <span className={cx('absolute inset-y-0 rounded-sm', p.arrived === null ? 'bg-del/40' : p.attempts > 1 ? 'bg-put' : 'bg-post')} style={{ left: `${(p.sent / end) * 100}%`, width: `${(((p.arrived ?? p.sent + 25) - p.sent) / end) * 100}%` }} />
              {p.delivered !== null && p.delivered > p.arrived! && <span className="absolute inset-y-1 border-y-2 border-dashed border-edge" style={{ left: `${(p.arrived! / end) * 100}%`, width: `${((p.delivered - p.arrived!) / end) * 100}%` }} />}
              {p.delivered !== null && <span className="absolute inset-y-0 w-1 bg-ink" style={{ left: `${(p.delivered / end) * 100}%` }} />}
            </span>
            <span className="w-14 shrink-0 text-right tabular-nums">{p.delivered === null ? 'lost' : `${p.delivered} ms`}</span>
          </li>
        ))}
      </ol>
      <p className="text-[0.95rem] text-mute"><b className="text-post">Blue</b> in transit, <b className="text-put">amber</b> lost and resent, dashed: arrived but waiting for an earlier packet, dark mark: usable by the app.</p>
    </Tool>
  )
}

export function RealtimeTool() {
  const [clients, setClients] = useState(1000)
  const [poll, setPoll] = useState(5)
  const [events, setEvents] = useState(2)
  const rows = realtimeCost({ clients, pollSeconds: poll, eventsPerMin: events })
  const max = Math.max(...rows.map((r) => r.overheadKBPerMin))
  const n = (x: number) => x.toLocaleString('en', { maximumFractionDigits: x < 10 ? 1 : 0 })
  return (
    <Tool title="Cost of staying up to date" intro="How much traffic it takes to tell shoppers about order status changes." controls={<>
      <Slider label="Connected shoppers" value={clients} min={100} max={20000} step={100} onChange={setClients} />
      <Slider label="Poll every" unit=" s" value={poll} min={1} max={60} onChange={setPoll} />
      <Slider label="Updates per shopper, per minute" value={events} min={0} max={30} onChange={setEvents} />
      <p className="text-[0.95rem] text-mute">Assumes {HEADERS} bytes of HTTP/1.1 headers per round trip, 25 ms one-way latency and updates at random moments. Push rows leave out connection setup and heartbeats.</p>
    </>}>
      <div className="overflow-x-auto"><table className="w-full min-w-[30rem] text-left text-[0.97rem]"><thead><tr className="border-b-2 border-ink align-bottom leading-tight">{['Technique', 'Requests per min', 'Empty answers', 'Average delay', 'Overhead per min'].map((h) => <th key={h} className="py-2 pr-3">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.name} className="border-b border-line tabular-nums"><th scope="row" className="py-2 pr-3">{r.name}</th><td className="pr-3">{r.requestsPerMin ? n(r.requestsPerMin) : '0, one open connection'}</td><td className="pr-3">{n(r.wastedPct)}%</td><td className="pr-3">{n(r.avgLatencyMs)} ms</td><td className="w-40"><span className="block h-2.5 min-w-px bg-post" style={{ width: `${max ? (r.overheadKBPerMin / max) * 100 : 0}%` }} />{r.overheadKBPerMin > 1024 ? `${n(r.overheadKBPerMin / 1024)} MB` : `${n(r.overheadKBPerMin)} KB`}</td></tr>)}</tbody></table></div>
      <p className="text-mute">The price of push is state: every shopper holds a connection open on some server.</p>
    </Tool>
  )
}

const START: Binding[] = [{ queue: 'email', key: 'order.paid' }, { queue: 'warehouse', key: 'order.*' }, { queue: 'analytics', key: '#' }, { queue: 'fraud', key: 'payment.*.failed' }]
export function AmqpTool() {
  const [type, setType] = useState<ExchangeType>('topic')
  const [key, setKey] = useState('order.paid')
  const [b, setB] = useState(START)
  const hit = route(type, b, key)
  return (
    <Tool title="Exchange router" intro="Publish one event and see which queues get a copy. Edit the binding keys to change who listens." controls={<>
      <Choice label="Exchange type" value={type} onChange={setType} options={[{ id: 'direct', label: 'Direct' }, { id: 'fanout', label: 'Fanout' }, { id: 'topic', label: 'Topic' }]} />
      <label className="block"><span className="mb-1 block font-semibold">Routing key</span><input className="field field-code" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} list="keys" /><datalist id="keys">{['order.paid', 'order.cancelled', 'order.paid.eu', 'payment.card.failed'].map((k) => <option key={k}>{k}</option>)}</datalist></label>
      <p className="text-[0.95rem] text-mute">{type === 'direct' ? 'Direct: the keys must be equal.' : type === 'fanout' ? 'Fanout: keys are ignored, every bound queue gets a copy.' : 'Topic: * matches exactly one word, # matches zero or more.'}</p>
    </>}>
      <Verdict ok={hit.length > 0} title={hit.length ? `Copied to ${hit.length} ${hit.length === 1 ? 'queue' : 'queues'}` : 'No queue matched'}>{hit.length ? hit.join(', ') : 'The broker drops the message, unless it was published as mandatory or an alternate exchange exists.'}</Verdict>
      <ul className="space-y-2">{b.map((x, i) => { const on = hit.includes(x.queue); return <li key={x.queue} className={cx('grid items-center gap-2 rounded-lg border-2 bg-card p-2 pl-4 sm:grid-cols-[8rem_1fr_6rem]', on ? 'border-get' : 'border-line')}><b>{x.queue}</b><input aria-label={`Binding key for ${x.queue}`} disabled={type === 'fanout'} className="field field-code disabled:opacity-50" spellCheck={false} value={x.key} onChange={(e) => setB(b.map((y, j) => (j === i ? { ...y, key: e.target.value } : y)))} /><span className={on ? 'font-bold text-get' : 'text-mute'}>{on ? 'Receives' : 'Nothing'}</span></li> })}</ul>
    </Tool>
  )
}

export function ProtobufTool() {
  const [name, setName] = useState('Copper kettle')
  const [price, setPrice] = useState(3490)
  const [inStock, setInStock] = useState(true)
  const p = { id: 'prd_1', name, priceCents: price, inStock, tags: ['kitchen', 'copper'] }
  const fields = encodeProduct(p)
  const pb = fields.reduce((s, f) => s + f.bytes.length, 0)
  const js = new TextEncoder().encode(JSON.stringify(p)).length
  const hues = ['bg-post/20', 'bg-get/20', 'bg-put/20', 'bg-patch/20', 'bg-del/20', 'bg-del/20']
  return (
    <Tool title="JSON against Protocol Buffers" intro="The same product, encoded both ways. The bytes are the real protobuf wire format." controls={<>
      <label className="block"><span className="mb-1 block font-semibold">Name</span><input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
      <Slider label="Price in cents" value={price} min={0} max={100000} step={10} onChange={setPrice} />
      <Toggle label="In stock" hint="false is a default value, so it takes no bytes" checked={inStock} onChange={setInStock} />
    </>}>
      {([['JSON', js, 'bg-put'], ['Protobuf', pb, 'bg-post']] as const).map(([n, v, c]) => <div key={n}><p className="flex justify-between"><b>{n}</b><span className="tabular-nums">{v} bytes</span></p><span className={cx('block h-4 rounded-sm', c)} style={{ width: `${(v / js) * 100}%` }} /></div>)}
      <div className="space-y-2">{fields.map((f, i) => <div key={i} className="grid gap-x-3 sm:grid-cols-[9rem_1fr]"><span className="font-mono text-[0.85rem]">{f.label}</span><span className={cx('break-all rounded px-2 py-0.5 font-mono text-[0.85rem]', hues[i % 6])}>{f.bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ')}</span></div>)}</div>
      <p className="text-mute">Field names never travel, only their numbers. That is why a field number must never be reused. Compression narrows the size gap on large, repetitive JSON.</p>
    </Tool>
  )
}

const Q = [
  { id: 'browser', label: 'Browsers call it directly' }, { id: 'public', label: 'Outside partners integrate with it' }, { id: 'shapes', label: 'Many screens need different fields' },
  { id: 'push', label: 'The server must push updates' }, { id: 'duplex', label: 'Client also sends a constant stream' }, { id: 'internal', label: 'Service to service, low latency matters' }, { id: 'async', label: 'Work may finish later or while a consumer is down' },
]
export function ChooserTool() {
  const [on, set] = useState<string[]>(['browser', 'public'])
  const h = (x: string) => on.includes(x)
  const picks: [string, string][] = []
  if (h('async')) picks.push(['Message broker (AMQP or Kafka)', 'Producers and consumers do not need to be up at the same time. Expose a normal HTTP API to outsiders and publish events behind it.'])
  if (h('duplex')) picks.push([h('internal') && !h('browser') ? 'gRPC bidirectional streaming' : 'WebSocket', 'Traffic flows both ways at any moment.'])
  else if (h('push')) picks.push([h('internal') && !h('browser') ? 'gRPC server streaming' : 'Server-sent events', h('internal') && !h('browser') ? 'Typed stream over HTTP/2 between your own services.' : 'Push over ordinary HTTP, with automatic reconnection. Use WebSocket only if the client also streams.'])
  if (h('internal') && !h('browser') && !h('public')) picks.push(['gRPC', 'Generated clients, deadlines and compact payloads. Keep it behind a gateway.'])
  if (h('shapes') && h('browser')) picks.push(['GraphQL, or a backend for frontend', 'Worth it once several clients really need different shapes. Budget for cost limits and batching.'])
  if (h('public') || !picks.length || (h('browser') && !h('shapes') && !h('duplex') && !h('push'))) picks.push(['REST over HTTP with OpenAPI', 'The widest tooling, caching at every hop, and nothing for a partner to install.'])
  return (
    <Tool title="Protocol chooser" intro="Tick what is true for your API. Systems often end up with two answers, for different edges." controls={Q.map((q) => <Toggle key={q.id} label={q.label} checked={h(q.id)} onChange={(v) => set(v ? [...on, q.id] : on.filter((x) => x !== q.id))} />)}>
      <ol className="space-y-3">{picks.map(([n, why], i) => <li key={n} className="rounded-r-md border-l-[5px] border-tape bg-card py-3 pl-4 pr-3"><b className="text-lg">{n}</b>{i === 0 && picks.length > 1 && <span className="text-mute"> for that part</span>}<p>{why}</p></li>)}</ol>
    </Tool>
  )
}
