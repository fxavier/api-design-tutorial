import { useMemo, useState } from 'react'
import { Check, X } from 'lucide-react'
import type { Question } from '../lib/parse.ts'
import { update, useProgress } from '../lib/store.ts'
import { shuffled } from '../lib/shuffle.ts'
import { cx } from './ui.tsx'
import { Inline } from './Blocks.tsx'

export function Quiz({ questions, slug }: { questions: Question[]; slug: string }) {
  const [round, setRound] = useState(1)
  const [picked, setPicked] = useState<Record<number, number>>({})
  const best = useProgress().quiz[slug]
  const order = useMemo(() => questions.map((q, i) => shuffled(q.options, `${slug}${i}r${round}`)), [questions, slug, round])
  const answered = Object.keys(picked).length
  const right = Object.entries(picked).filter(([q, o]) => order[+q][o].ok).length
  const pick = (q: number, o: number) => {
    const next = { ...picked, [q]: o }
    setPicked(next)
    if (Object.keys(next).length === questions.length) {
      const score = Object.entries(next).filter(([a, b]) => order[+a][b].ok).length
      update((p) => ({ quiz: { ...p.quiz, [slug]: { right: Math.max(score, p.quiz[slug]?.right ?? 0), total: questions.length } } }))
    }
  }
  return (
    <section className="my-8 space-y-8" aria-label="Quiz">
      {questions.map((q, i) => (
        <fieldset key={`${round}-${i}`}>
          <legend className="mb-3 max-w-[68ch] text-lg font-semibold leading-snug">{i + 1}. <Inline text={q.q} /></legend>
          <div className="space-y-2">
            {order[i].map((o, j) => {
              const done = picked[i] !== undefined
              const mine = picked[i] === j
              return (
                <button key={j} disabled={done} aria-pressed={mine} onClick={() => pick(i, j)} className={cx('flex min-h-12 w-full items-start gap-3 rounded-lg border-[1.5px] bg-card px-4 py-2.5 text-left leading-snug disabled:cursor-default disabled:opacity-100', !done && 'border-line hover:border-ink', done && (o.ok ? 'border-2 border-get' : mine ? 'border-2 border-del' : 'border-line text-mute'))}>
                  <span className="mt-0.5 size-5 shrink-0">{done && o.ok ? <Check className="text-get" size={20} strokeWidth={3} aria-label="Correct answer" /> : done && mine ? <X className="text-del" size={20} strokeWidth={3} aria-label="Your answer, wrong" /> : <span aria-hidden className="block size-5 rounded-full border-2 border-edge" />}</span>
                  <span><Inline text={o.text} /></span>
                </button>
              )
            })}
          </div>
          {picked[i] !== undefined && <p role="status" className="mt-3 max-w-[70ch]"><b className={order[i][picked[i]].ok ? 'text-get' : 'text-del'}>{order[i][picked[i]].ok ? 'Correct.' : 'Not quite.'}</b> <Inline text={q.why} /></p>}
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-4">
        <p>{answered === questions.length ? <b>You got {right} of {questions.length}.</b> : `${answered} of ${questions.length} answered.`}{best && ` Best: ${best.right} of ${best.total}.`}</p>
        {answered > 0 && <button className="btn btn-sm" onClick={() => { setPicked({}); setRound(round + 1) }}>Try the quiz again</button>}
      </div>
    </section>
  )
}
