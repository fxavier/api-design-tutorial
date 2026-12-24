import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, X } from 'lucide-react'
import { checkRules, parseBlocks, type Exercise } from '../lib/parse.ts'
import { shuffled } from '../lib/shuffle.ts'
import { update, useProgress } from '../lib/store.ts'
import { Blocks, Inline } from './Blocks.tsx'
import { Code, Verdict, cx } from './ui.tsx'

export const KIND = { write: 'Write it', classify: 'Sort it', order: 'Put in order' } as const

export function ExerciseCard({ ex, slug }: { ex: Exercise; slug: string }) {
  const id = `${slug}/${ex.id}`
  const solved = useProgress().ex[id]
  const solve = () => update((p) => ({ ex: { ...p.ex, [id]: true } }))
  return (
    <section id={ex.id} className="panel my-6 scroll-mt-20" aria-label={`Exercise: ${ex.title}`}>
      <header className="flex items-start justify-between gap-3 p-4 pb-0 sm:p-5 sm:pb-0"><h3 className="text-[1.35rem]">{ex.title}</h3><span className={cx('flex shrink-0 items-center gap-1.5 text-[0.95rem]', solved ? 'font-semibold text-get' : 'text-mute')}>{solved && <Check size={17} strokeWidth={3} aria-hidden />}{solved ? 'Solved' : KIND[ex.kind]}</span></header>
      <div className="px-4 pb-4 sm:px-5 [&>p]:my-3"><Blocks blocks={parseBlocks(ex.scenario, id)} slug={slug} /></div>
      <div className="perf p-4 sm:p-5">
        {ex.kind === 'write' ? <Write ex={ex} onSolve={solve} /> : ex.kind === 'classify' ? <Classify ex={ex} onSolve={solve} /> : <Order ex={ex} onSolve={solve} />}
      </div>
    </section>
  )
}

function Write({ ex, onSolve }: { ex: Extract<Exercise, { kind: 'write' }>; onSolve: () => void }) {
  const [text, setText] = useState(ex.start)
  const [result, setResult] = useState<ReturnType<typeof checkRules> | null>(null)
  const [hint, setHint] = useState(false)
  const [show, setShow] = useState(false)
  const pass = result?.every((r) => r.ok)
  const run = () => { const r = checkRules(ex.rules, text); setResult(r); if (r.every((x) => x.ok)) onSolve() }
  return (
    <div className="space-y-4">
      <label className="block"><span className="mb-1.5 block font-semibold">Your answer</span>
        <textarea className="field field-code" spellCheck={false} autoCapitalize="off" autoCorrect="off" rows={Math.max(5, ex.solution.split('\n').length + 1)} value={text} onChange={(e) => { setText(e.target.value); setResult(null) }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run() }} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-act" onClick={run}>Check answer</button>
        {ex.hint && <button className="btn" aria-expanded={hint} onClick={() => setHint(!hint)}>{hint ? 'Hide hint' : 'Show hint'}</button>}
        <button className="btn" aria-expanded={show} onClick={() => setShow(!show)}>{show ? 'Hide solution' : 'Show solution'}</button>
      </div>
      {hint && <p className="max-w-[70ch]"><Inline text={ex.hint} /></p>}
      {result && (
        <div role="status">
          <ul className="space-y-1.5">{result.map((r) => <li key={r.label} className="flex gap-2.5"><span className={cx('mt-1 shrink-0', r.ok ? 'text-get' : 'text-del')}>{r.ok ? <Check size={18} strokeWidth={3} aria-label="Met" /> : <X size={18} strokeWidth={3} aria-label="Not met" />}</span><span><Inline text={r.label} /></span></li>)}</ul>
          {pass && <div className="mt-4"><Verdict ok title="Solved"><Inline text={ex.why} /></Verdict></div>}
        </div>
      )}
      {show && <div><Code code={ex.solution} lang={ex.lang} className="rounded-lg" />{!pass && <p className="mt-3 max-w-[70ch]"><Inline text={ex.why} /></p>}</div>}
    </div>
  )
}

function Classify({ ex, onSolve }: { ex: Extract<Exercise, { kind: 'classify' }>; onSolve: () => void }) {
  const [pick, setPick] = useState<Record<number, string>>({})
  const [checked, setChecked] = useState(false)
  const items = shuffled(ex.items, ex.id)
  const right = items.filter((x, i) => pick[i] === x.bucket).length
  const run = () => { setChecked(true); if (right === items.length) onSolve() }
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line">
        {items.map((it, i) => {
          const ok = pick[i] === it.bucket
          return (
            <li key={it.text} className="grid gap-2 py-3 md:grid-cols-[minmax(0,1fr)_15rem] md:gap-5">
              <div><Inline text={it.text} />{checked && <p className={cx('mt-1 text-[0.97rem]', ok ? 'text-get' : 'text-del')}>{ok ? 'Right. ' : 'Look again. '}{ok && <span className="text-mute"><Inline text={it.why} /></span>}</p>}</div>
              <select className="field" aria-label={`Answer for: ${it.text.replace(/[`*]/g, '')}`} value={pick[i] ?? ''} onChange={(e) => { setPick({ ...pick, [i]: e.target.value }); setChecked(false) }}>
                <option value="" disabled>Choose…</option>{ex.buckets.map((b) => <option key={b}>{b}</option>)}
              </select>
            </li>
          )
        })}
      </ul>
      <button className="btn btn-act" disabled={Object.keys(pick).length < items.length} onClick={run}>Check answers</button>
      {checked && <Verdict ok={right === items.length} title={`${right} of ${items.length} right`}>{right === items.length && <Inline text={ex.why} />}</Verdict>}
    </div>
  )
}

function Order({ ex, onSolve }: { ex: Extract<Exercise, { kind: 'order' }>; onSolve: () => void }) {
  const [steps, setSteps] = useState(() => { const s = shuffled(ex.steps, ex.id); return s.every((x, i) => x === ex.steps[i]) ? s.reverse() : s })
  const [checked, setChecked] = useState(false)
  const right = steps.filter((s, i) => s === ex.steps[i]).length
  const move = (i: number, d: number) => { const s = [...steps]; [s[i], s[i + d]] = [s[i + d], s[i]]; setSteps(s); setChecked(false) }
  return (
    <div className="space-y-4">
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={s} className={cx('flex items-center gap-3 rounded-lg border-[1.5px] bg-paper py-1.5 pl-3 pr-1.5', checked ? (s === ex.steps[i] ? 'border-get' : 'border-del') : 'border-line')}>
            <span className="w-5 shrink-0 text-right font-bold tabular-nums">{i + 1}</span><span className="min-w-0 flex-1 leading-snug"><Inline text={s} /></span>
            <span className="flex shrink-0"><button className="grid size-10 place-items-center rounded hover:bg-sunk" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move step ${i + 1} up`}><ArrowUp size={18} /></button><button className="grid size-10 place-items-center rounded hover:bg-sunk" disabled={i === steps.length - 1} onClick={() => move(i, 1)} aria-label={`Move step ${i + 1} down`}><ArrowDown size={18} /></button></span>
          </li>
        ))}
      </ol>
      <button className="btn btn-act" onClick={() => { setChecked(true); if (right === steps.length) onSolve() }}>Check order</button>
      {checked && <Verdict ok={right === steps.length} title={right === steps.length ? 'Solved' : `${right} of ${steps.length} in the right place`}>{right === steps.length && <Inline text={ex.why} />}</Verdict>}
    </div>
  )
}
