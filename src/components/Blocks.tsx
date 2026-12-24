import { useEffect, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, ChevronLeft, ChevronRight, Lightbulb, Play, RotateCcw, ScanSearch, Store, TriangleAlert } from 'lucide-react'
import type { Block, Message, NoteKind } from '../lib/parse.ts'
import { termByKey } from '../content/glossary.ts'
import { WIDGETS } from '../labs/widgets.tsx'
import { CodeTabs, cx } from './ui.tsx'
import { Quiz } from './Quiz.tsx'
import { ExerciseCard } from './Exercise.tsx'

export function Inline({ text }: { text: string }): ReactNode {
  const out: ReactNode[] = []
  let at = 0
  for (const m of text.matchAll(/`([^`]+)`|\*\*(.+?)\*\*|\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\(([^)]+)\)/g)) {
    out.push(text.slice(at, m.index))
    const k = m.index
    if (m[1]) out.push(<code key={k} className="icode">{m[1]}</code>)
    else if (m[2]) out.push(<strong key={k}><Inline text={m[2]} /></strong>)
    else if (m[3]) out.push(<Term key={k} name={m[3]} label={m[4] ?? m[3]} />)
    else out.push(<a key={k} className="link" href={m[6]} {...(m[6].startsWith('#') ? {} : { target: '_blank', rel: 'noreferrer' })}><Inline text={m[5]} /></a>)
    at = k + m[0].length
  }
  out.push(text.slice(at))
  return out
}

function Term({ name, label }: { name: string; label: string }) {
  const [open, set] = useState(false)
  const t = termByKey(name)
  if (!t) return label
  return (
    <span className="relative" onKeyDown={(e) => e.key === 'Escape' && set(false)} onBlur={() => set(false)}>
      <button type="button" aria-expanded={open} onClick={() => set(!open)} className="cursor-help border-b-2 border-dotted border-edge text-left font-[550] hover:border-ink">{label}</button>
      {open && <span role="note" className="fixed inset-x-4 bottom-4 z-40 block rounded-lg border-2 border-ink bg-card p-4 text-base font-normal leading-normal sm:absolute sm:inset-x-auto sm:bottom-auto sm:left-0 sm:top-full sm:mt-1 sm:w-80"><b className="block">{t.term}</b>{t.def}</span>}
    </span>
  )
}

const NOTES: Record<NoteKind, { icon: ReactNode; label: string; cls: string }> = {
  tip: { icon: <Lightbulb size={20} />, label: 'Tip', cls: 'border-post text-post' },
  warn: { icon: <TriangleAlert size={20} />, label: 'Watch out', cls: 'border-del text-del' },
  slide: { icon: <ScanSearch size={20} />, label: 'Correcting the slide', cls: 'border-patch text-patch' },
  case: { icon: <Store size={20} />, label: 'At Baobab', cls: 'border-get text-get' },
}

function Seq({ title, actors, messages }: { title: string; actors: string[]; messages: Message[] }) {
  const [step, setStep] = useState(messages.length)
  const [playing, setPlaying] = useState(false)
  const all = step === messages.length
  useEffect(() => {
    if (!playing) return
    if (step >= messages.length) { setPlaying(false); return }
    const t = setTimeout(() => setStep(step + 1), 1300)
    return () => clearTimeout(t)
  }, [playing, step, messages.length])
  const x = (a: string) => ((actors.indexOf(a) + 0.5) / actors.length) * 100
  return (
    <figure className="panel my-6 overflow-hidden">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-line py-1.5 pl-4 pr-2">
        <span className="font-semibold">{title}</span>
        <span className="flex gap-1">
          <button className="btn btn-sm" onClick={() => { setPlaying(false); setStep(Math.max(1, step - 1)) }} disabled={step <= 1} aria-label="Previous step"><ChevronLeft size={16} /></button>
          <button className="btn btn-sm" onClick={() => { setStep(all ? 1 : step); setPlaying(true) }} disabled={playing}>{all ? <RotateCcw size={15} /> : <Play size={15} />} {all ? 'Replay' : 'Play'}</button>
          <button className="btn btn-sm" onClick={() => { setPlaying(false); setStep(step + 1) }} disabled={all} aria-label="Next step"><ChevronRight size={16} /></button>
        </span>
      </figcaption>
      <div className="px-2 pb-4 pt-3 sm:px-4">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${actors.length}, minmax(0,1fr))` }}>
          {actors.map((a) => <div key={a} className="px-0.5 text-center sm:px-1"><span className="inline-block rounded-md bg-ink px-1.5 py-1 text-[0.82rem] font-semibold leading-tight text-paper sm:px-3 sm:text-[0.95rem]">{a}</span></div>)}
        </div>
        <ol className="relative">
          {actors.map((a) => <li key={a} aria-hidden className="absolute inset-y-0 w-0 border-l-2 border-line" style={{ left: `${x(a)}%` }} />)}
          {messages.map((m, i) => {
            const a = x(m.from), b = x(m.to), self = a === b
            const lo = Math.min(a, b), w = Math.abs(a - b)
            const color = m.kind === 'lost' ? 'border-del text-del' : m.kind === 'reply' ? 'border-get text-get' : 'border-post text-post'
            // Keep the label over its arrow but never narrower than 46% of the diagram.
            const tw = Math.max(w, self ? 70 : 46)
            const tl = Math.min(Math.max(lo + w / 2 - tw / 2, 0), 100 - tw)
            return (
              <li key={i} className={cx('relative pt-3 transition-opacity', i >= step && 'opacity-10')} aria-hidden={i >= step}>
                <p className="relative text-center text-[0.92rem] leading-snug" style={{ marginLeft: `${tl}%`, width: `${tw}%` }}><span className="bg-card px-1 [box-decoration-break:clone]"><span className="sr-only">{m.from} to {m.to}{m.kind === 'lost' ? ', fails' : ''}: </span><Inline text={m.text} /></span></p>
                <div aria-hidden className="relative h-4">
                  {self ? <span className={cx('absolute top-1 size-2.5 -translate-x-1/2 rounded-full border-2 bg-current', color)} style={{ left: `${a}%` }} /> : (
                    <span className={cx('absolute top-2 border-t-2', color, m.kind !== 'call' && 'border-dashed')} style={{ left: `${lo}%`, width: `${m.kind === 'lost' ? w * 0.6 : w}%`, ...(m.kind === 'lost' && b < a ? { left: `${lo + w * 0.4}%` } : {}) }}>
                      {m.kind === 'lost'
                        ? <b className={cx('absolute -top-[0.95rem] text-xl leading-none', b > a ? '-right-2' : '-left-2')}>×</b>
                        : <i className={cx('absolute -top-[7px] border-y-[6px] border-y-transparent', b > a ? 'right-0 border-l-[10px] border-l-current' : 'left-0 border-r-[10px] border-r-current')} />}
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      </div>
    </figure>
  )
}

function Flow({ title, steps }: { title: string; steps: { title: string; text: string }[] }) {
  return (
    <figure className="my-6">
      {title && <figcaption className="mb-2 font-semibold">{title}</figcaption>}
      <ol className="flex flex-col gap-1 md:flex-row md:items-stretch">
        {steps.map((s, i) => (
          <li key={s.title} className="flex flex-1 flex-col items-center gap-1 md:flex-row">
            <div className="panel h-full w-full flex-1 px-3 py-2.5"><b className="block leading-tight">{s.title}</b><span className="text-[0.94rem] leading-snug text-mute"><Inline text={s.text} /></span></div>
            {i < steps.length - 1 && <span aria-hidden className="shrink-0 text-edge"><ArrowRight size={18} className="hidden md:block" /><ArrowDown size={18} className="md:hidden" /></span>}
          </li>
        ))}
      </ol>
    </figure>
  )
}

export function Blocks({ blocks, slug }: { blocks: Block[]; slug: string }) {
  return blocks.map((b, i) => <One key={i} b={b} slug={slug} />)
}

function One({ b, slug }: { b: Block; slug: string }) {
  switch (b.t) {
    case 'h': return b.level === 2 ? <h2 id={b.id} className="mb-3 mt-12 text-[1.75rem]"><Inline text={b.text} /></h2> : <h3 id={b.id} className="mb-2 mt-8 text-[1.3rem]"><Inline text={b.text} /></h3>
    case 'p': return <p className="my-4 max-w-[70ch]"><Inline text={b.text} /></p>
    case 'list': { const L = b.ordered ? 'ol' : 'ul'; return <L className={cx('my-4 max-w-[70ch] space-y-1.5 pl-6 marker:text-mute', b.ordered ? 'list-decimal' : 'list-disc')}>{b.items.map((x, i) => <li key={i} className="pl-1"><Inline text={x} /></li>)}</L> }
    case 'table': return (
      <div className="my-6 overflow-x-auto rounded-lg border-[1.5px] border-line bg-card" tabIndex={0} role="region" aria-label="Table">
        <table className="w-full min-w-[34rem] text-left text-[0.98rem] leading-snug">
          <thead><tr className="border-b-2 border-ink">{b.head.map((h, i) => <th key={i} scope="col" className="px-3.5 py-2.5 align-bottom"><Inline text={h} /></th>)}</tr></thead>
          <tbody className="divide-y divide-line">{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={cx('px-3.5 py-2.5 align-top', j === 0 && 'font-semibold')}><Inline text={c} /></td>)}</tr>)}</tbody>
        </table>
      </div>
    )
    case 'code': return <CodeTabs tabs={b.tabs} />
    case 'note': { const n = NOTES[b.kind]; return (
      <aside className={cx('my-6 border-l-[5px] bg-card py-3 pl-4 pr-4', n.cls)}>
        <p className="flex items-center gap-2 font-bold"><span aria-hidden>{n.icon}</span>{n.label}{b.title && `: ${b.title}`}</p>
        <div className="text-ink [&>*:last-child]:mb-0 [&>p]:my-2"><Blocks blocks={b.blocks} slug={slug} /></div>
      </aside>
    ) }
    case 'seq': return <Seq {...b} />
    case 'flow': return <Flow {...b} />
    case 'widget': { const W = WIDGETS[b.id]; return <W arg={b.arg} /> }
    case 'quiz': return <Quiz questions={b.questions} slug={slug} />
    case 'exercise': return <ExerciseCard ex={b.ex} slug={slug} />
    case 'interview': return (
      <details className="panel group my-6">
        <summary className="flex min-h-12 list-none items-start gap-3 p-4 [&::-webkit-details-marker]:hidden"><ChevronRight aria-hidden className="mt-0.5 shrink-0 transition-transform group-open:rotate-90" size={20} /><span><b>Interview question.</b> <Inline text={b.q} /></span></summary>
        <div className="border-t-[1.5px] border-line px-4 pb-2 pl-12"><Blocks blocks={b.blocks} slug={slug} /></div>
      </details>
    )
  }
}
