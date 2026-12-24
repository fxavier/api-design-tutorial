import { useState } from 'react'
import { Link } from 'react-router'
import { Check } from 'lucide-react'
import { EXERCISES, PARTS } from '../lib/content.ts'
import { useProgress } from '../lib/store.ts'
import { KIND } from '../components/Exercise.tsx'
import { Choice } from '../components/ui.tsx'

export default function Exercises() {
  const { ex: solved } = useProgress()
  const [show, setShow] = useState<'all' | 'open' | 'write' | 'classify' | 'order'>('all')
  const n = EXERCISES.filter(({ module, ex }) => solved[`${module.slug}/${ex.id}`]).length
  const rows = EXERCISES.filter(({ module, ex }) => show === 'all' || (show === 'open' ? !solved[`${module.slug}/${ex.id}`] : ex.kind === show))
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8 lg:py-12">
      <h1 className="text-[clamp(2.2rem,5vw,3.4rem)] font-extrabold">Exercises</h1>
      <p className="mb-6 mt-3 max-w-[62ch] text-lg">Problems from the Baobab shop. You have solved {n} of {EXERCISES.length}. Each one opens inside its module, next to what you need to solve it.</p>
      <Choice label="Show" value={show} onChange={setShow} options={[{ id: 'all', label: 'All' }, { id: 'open', label: 'Not solved' }, { id: 'write', label: KIND.write }, { id: 'classify', label: KIND.classify }, { id: 'order', label: KIND.order }]} />
      {PARTS.map((p) => {
        const list = rows.filter((r) => r.module.part === p.n)
        return list.length ? <section key={p.n} className="mt-9"><h2 className="border-b-2 border-ink pb-2 text-2xl">{p.title}</h2><ul className="divide-y divide-line">{list.map(({ module, ex }) => { const ok = solved[`${module.slug}/${ex.id}`]; return <li key={ex.id}><Link to={`/m/${module.slug}?s=${ex.id}`} className="group flex items-center justify-between gap-4 py-3"><span className="leading-snug"><b className="decoration-tape decoration-[3px] underline-offset-4 group-hover:underline">{ex.title}</b><span className="block text-mute">{module.title}</span></span><span className={ok ? 'flex shrink-0 items-center gap-1.5 font-semibold text-get' : 'shrink-0 text-mute'}>{ok ? <><Check size={17} strokeWidth={3} aria-hidden />Solved</> : KIND[ex.kind]}</span></Link></li> })}</ul></section> : null
      })}
      {!rows.length && <p className="mt-10 text-lg">All solved. Choose "All" to revisit any of them.</p>}
    </div>
  )
}
