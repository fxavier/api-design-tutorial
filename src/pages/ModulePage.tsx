import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Check } from 'lucide-react'
import { MODULES, PARTS, moduleBySlug } from '../lib/content.ts'
import { update, useProgress } from '../lib/store.ts'
import { Blocks, Inline } from '../components/Blocks.tsx'
import { cx } from '../components/ui.tsx'
import { NotFound } from './NotFound.tsx'

export default function ModulePage() {
  const m = moduleBySlug(useParams().slug)
  const done = useProgress().done
  const [active, setActive] = useState('')
  useEffect(() => {
    if (!m) return
    document.title = `${m.title} | API Design`
    update(() => ({ last: m.slug }))
    const seen = new IntersectionObserver((es) => { const v = es.find((e) => e.isIntersecting); if (v) setActive(v.target.id) }, { rootMargin: '-80px 0px -65% 0px' })
    document.querySelectorAll('#article h2[id]').forEach((h) => seen.observe(h))
    return () => { seen.disconnect(); document.title = 'API Design, end to end' }
  }, [m])
  if (!m) return <NotFound />
  const i = MODULES.indexOf(m)
  const prev = MODULES[i - 1], next = MODULES[i + 1]
  const toc = m.blocks.filter((b) => b.t === 'h' && b.level === 2) as { id: string; text: string }[]
  return (
    <div className="mx-auto flex max-w-6xl gap-10 px-4 py-8 sm:px-8 lg:py-12">
      <article id="article" key={m.slug} className="min-w-0 max-w-[50rem] flex-1">
        <header className="border-b-2 border-ink pb-6">
          <p className="text-mute">{PARTS[m.part - 1].title}, module {m.n} of {MODULES.length}</p>
          <h1 className="mt-2 text-[clamp(2.2rem,5vw,3.4rem)] font-extrabold leading-[1.02] tracking-[-0.025em]">{m.title}</h1>
          <p className="mt-4 max-w-[62ch] text-xl leading-normal"><Inline text={m.summary} /></p>
          <p className="mt-3 text-[0.97rem] text-mute">About {m.minutes} minutes. {m.slides ? `Builds on slide${m.slides.includes(',') || m.slides.includes('-') ? 's' : ''} ${m.slides}.` : 'Goes beyond the slides.'}</p>
        </header>
        <Blocks blocks={m.blocks} slug={m.slug} />
        <footer className="mt-14 border-t-2 border-ink pt-6">
          <button className={cx('btn w-full sm:w-auto', !done[m.slug] && 'btn-act')} aria-pressed={!!done[m.slug]} onClick={() => update((p) => ({ done: { ...p.done, [m.slug]: !p.done[m.slug] } }))}>{done[m.slug] ? <><Check size={18} strokeWidth={3} /> Done. Mark as not done</> : 'Mark as done'}</button>
          <nav aria-label="Between modules" className="mt-6 grid gap-3 sm:grid-cols-2">
            {prev ? <Link to={`/m/${prev.slug}`} className="panel p-4 hover:border-ink"><span className="block text-mute">Previous</span><b>{prev.title}</b></Link> : <span />}
            {next ? <Link to={`/m/${next.slug}`} className="panel p-4 hover:border-ink sm:text-right"><span className="block text-mute">Next</span><b>{next.title}</b></Link> : <Link to="/exercises" className="panel p-4 hover:border-ink sm:text-right"><span className="block text-mute">Finished the last module?</span><b>Review the exercises</b></Link>}
          </nav>
        </footer>
      </article>
      <aside className="sticky top-24 hidden max-h-[calc(100dvh-8rem)] w-52 shrink-0 self-start overflow-y-auto text-[0.95rem] xl:block"><p className="mb-2 font-semibold">On this page</p><ul>{toc.map((t) => <li key={t.id}><Link replace to={`?s=${t.id}`} onClick={() => document.getElementById(t.id)?.scrollIntoView()} className={cx('block border-l-4 py-1.5 pl-3 leading-tight', active === t.id ? 'border-tape font-semibold' : 'border-line text-mute hover:text-ink')}>{t.text.replace(/`/g, '')}</Link></li>)}</ul></aside>
    </div>
  )
}
