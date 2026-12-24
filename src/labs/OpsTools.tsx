import { useState } from 'react'
import { chained, errorBudget, pageThrough, retryStorm, type Jitter } from '../engine/resilience.ts'
import { Choice, Slider, Tool, Verdict, cx } from '../components/ui.tsx'

export function RetryTool() {
  const [clients, setClients] = useState(500)
  const [jitter, setJitter] = useState<Jitter>('none')
  const b = retryStorm(clients, jitter)
  const top = Math.max(...b)
  const scale = Math.max(...retryStorm(clients, 'none'))
  return (
    <Tool title="Retry storm" intro="The payment service fails for an instant and every client retries four times with exponential backoff." controls={<>
      <Choice label="Jitter" value={jitter} onChange={setJitter} options={[{ id: 'none', label: 'None' }, { id: 'full', label: 'Full jitter' }]} />
      <Slider label="Clients that failed together" value={clients} min={50} max={5000} step={50} onChange={setClients} />
    </>}>
      <Verdict ok={jitter === 'full'} title={`Peak: ${top.toLocaleString('en')} retries in 100 ms`}>{jitter === 'none' ? 'Backoff alone keeps everyone in step, so each wave hits like the first one.' : 'A random wait between 0 and the backoff value spreads the same retries out.'}</Verdict>
      <div className="flex h-36 items-end gap-px border-b-2 border-ink" role="img" aria-label="Retries over 8 seconds">{b.map((v, i) => <span key={i} className={cx('min-w-0 flex-1', jitter === 'none' ? 'bg-del' : 'bg-get')} style={{ height: `${(v / scale) * 100}%` }} />)}</div>
      <p className="flex justify-between text-[0.92rem] text-mute"><span>0 s</span><span>4 s</span><span>8 s</span></p>
    </Tool>
  )
}

export function BudgetTool() {
  const [slo, setSlo] = useState(99.9)
  const [rpm, setRpm] = useState(2000)
  const [deps, setDeps] = useState(4)
  const req = rpm * 60 * 24 * 30
  const e = errorBudget(slo, 30, req)
  return (
    <Tool title="Error budget" intro="What an availability target really permits over 30 days." controls={<>
      <Choice label="Target" value={String(slo)} onChange={(v) => setSlo(Number(v))} options={['99', '99.5', '99.9', '99.95', '99.99'].map((id) => ({ id, label: `${id}%` }))} />
      <Slider label="Requests per minute" value={rpm} min={100} max={50000} step={100} onChange={setRpm} />
      <Slider label="Services called in series" value={deps} min={1} max={12} onChange={setDeps} />
    </>}>
      <dl className="space-y-4">
        <div><dt className="text-mute">Complete downtime allowed</dt><dd className="text-3xl font-bold tabular-nums">{e.minutes >= 60 ? `${(e.minutes / 60).toFixed(1)} hours` : `${e.minutes.toFixed(1)} minutes`}</dd></div>
        <div><dt className="text-mute">Or failed requests, out of {req.toLocaleString('en')}</dt><dd className="text-3xl font-bold tabular-nums">{e.failures.toLocaleString('en')}</dd></div>
        <div><dt className="text-mute">Best case if every request needs all {deps} services, each at {slo}%</dt><dd className="text-3xl font-bold tabular-nums">{chained(slo, deps).toFixed(3)}%</dd></div>
      </dl>
    </Tool>
  )
}

export function PagingTool() {
  const [mode, setMode] = useState<'offset' | 'cursor'>('offset')
  const [n, setN] = useState(2)
  const r = pageThrough(mode, 20, 5, n)
  const Row = ({ xs }: { xs: number[] }) => <ol className="flex flex-wrap gap-2">{xs.map((x) => <li key={x} className={cx('rounded-md border-2 bg-card px-3 py-1.5 font-mono text-sm', r.duplicates.includes(x) ? 'border-del font-bold text-del' : 'border-line')}>ord_{x}</li>)}</ol>
  return (
    <Tool title="Page drift" intro="Someone reads orders newest first, five per page. New orders arrive before they ask for page 2." controls={<>
      <Choice label="Pagination" value={mode} onChange={setMode} options={[{ id: 'offset', label: 'Offset' }, { id: 'cursor', label: 'Cursor' }]} />
      <Slider label="New orders between pages" value={n} min={0} max={5} onChange={setN} />
      <p className="font-mono text-[0.85rem]">{mode === 'offset' ? 'ORDER BY id DESC LIMIT 5 OFFSET 5' : `WHERE id < ${r.page1.at(-1)} ORDER BY id DESC LIMIT 5`}</p>
    </>}>
      <p className="font-semibold">Page 1</p><Row xs={r.page1} />
      <p className="font-semibold">Page 2</p><Row xs={r.page2} />
      <Verdict ok={!r.duplicates.length} title={r.duplicates.length ? `${r.duplicates.length} seen twice` : 'No repeats, no gaps'}>{mode === 'cursor' ? 'The cursor says "after this row", so new rows at the top do not matter.' : r.duplicates.length ? 'Every row moved down, so the offset points at rows already shown. Deletions cause the opposite: skipped rows.' : 'Offset is fine while nothing changes.'}</Verdict>
    </Tool>
  )
}
