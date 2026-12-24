import { Link, useParams, useSearchParams } from 'react-router'
import { LABS, WIDGETS } from '../labs/widgets.tsx'
import { Tabs, cx } from '../components/ui.tsx'
import { NotFound } from './NotFound.tsx'

export default function Lab() {
  const lab = LABS.find((l) => l.id === useParams().id)
  const [sp, set] = useSearchParams()
  if (!lab) return <NotFound />
  const tool = lab.tools.find(([id]) => id === sp.get('tool'))?.[0] ?? lab.tools[0][0]
  const W = WIDGETS[tool]
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8 lg:py-12">
      <h1 className="text-[clamp(2.2rem,5vw,3.4rem)] font-extrabold">Playground</h1>
      <nav aria-label="Labs" className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-4">{LABS.map((l) => <Link key={l.id} to={`/lab/${l.id}`} aria-current={l.id === lab.id ? 'page' : undefined} className={cx('rounded-lg border-[1.5px] px-3 py-3 font-semibold leading-tight', l.id === lab.id ? 'border-act bg-act text-onact' : 'border-edge bg-card hover:border-ink')}>{l.title}</Link>)}</nav>
      <p className="my-5 text-lg">{lab.about}</p>
      <Tabs label={lab.title} value={tool} onChange={(id) => set({ tool: id }, { replace: true, preventScrollReset: true })} items={lab.tools.map(([id, label]) => ({ id, label }))} />
      <W key={tool} />
    </div>
  )
}
