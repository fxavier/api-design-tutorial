import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { BookA, Check, FlaskConical, Menu, Moon, Search, SquarePen, Sun, X } from 'lucide-react'
import { MODULES, PARTS } from '../lib/content.ts'
import { GLOSSARY } from '../content/glossary.ts'
import { LABS } from '../labs/widgets.tsx'
import { applyTheme, currentTheme, update, useProgress } from '../lib/store.ts'
import { cx } from './ui.tsx'

const PAGES = [{ to: '/lab/api', match: '/lab', label: 'Playground', Icon: FlaskConical }, { to: '/exercises', match: '/exercises', label: 'Exercises', Icon: SquarePen }, { to: '/glossary', match: '/glossary', label: 'Glossary', Icon: BookA }]

function Nav({ onGo }: { onGo?: () => void }) {
  const { done } = useProgress()
  const { pathname } = useLocation()
  const here = MODULES.find((m) => pathname === `/m/${m.slug}`)?.part
  const box = useRef<HTMLElement>(null)
  useEffect(() => { box.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' }) }, [pathname])
  return (
    <nav ref={box} aria-label="Modules" className="space-y-1 pb-10 text-[0.98rem]">
      {PARTS.map((p) => {
        const ms = MODULES.filter((m) => m.part === p.n)
        const n = ms.filter((m) => done[m.slug]).length
        return (
          <details key={`${p.n}-${here === p.n}`} open={here ? here === p.n : p.n === 1} className="group">
            <summary className="flex min-h-11 list-none items-center justify-between gap-2 rounded-md px-3 font-semibold leading-tight hover:bg-sunk [&::-webkit-details-marker]:hidden"><span>{p.title}</span><span className={cx('text-sm font-normal tabular-nums', n === ms.length ? 'text-get' : 'text-mute')}>{n}/{ms.length}</span></summary>
            <ul className="mb-2 ml-3 border-l-2 border-line">
              {ms.map((m) => <li key={m.slug}><NavLink onClick={onGo} to={`/m/${m.slug}`} className={({ isActive }) => cx('-ml-0.5 flex min-h-10 items-center justify-between gap-2 border-l-4 py-1 pl-3 pr-2 leading-tight', isActive ? 'border-tape bg-sunk font-semibold' : 'border-transparent text-mute hover:text-ink')}><span>{m.title}</span>{done[m.slug] && <Check size={16} strokeWidth={3} className="shrink-0 text-get" aria-label="Done" />}</NavLink></li>)}
            </ul>
          </details>
        )
      })}
    </nav>
  )
}

type Hit = { label: string; sub: string; to: string; hay: string }
function SearchBox({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const go = useNavigate()
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const index = useMemo<Hit[]>(() => [
    ...MODULES.map((m) => ({ label: m.title, sub: `Module ${m.n}`, to: `/m/${m.slug}`, hay: `${m.title} ${m.summary}` })),
    ...LABS.flatMap((l) => l.tools.map(([id, t]) => ({ label: t, sub: l.title, to: `/lab/${l.id}?tool=${id}`, hay: `${t} ${l.title} playground` }))),
    ...GLOSSARY.map((g) => ({ label: g.term, sub: 'Glossary', to: `/glossary?q=${encodeURIComponent(g.term)}`, hay: `${g.term} ${g.aka?.join(' ') ?? ''}` })),
    ...MODULES.flatMap((m) => m.blocks.flatMap((b) => (b.t === 'h' ? [{ label: b.text.replace(/`/g, ''), sub: m.title, to: `/m/${m.slug}?s=${b.id}`, hay: `${b.text} ${m.title}` }] : []))),
  ], [])
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = words.length ? index.filter((h) => words.every((w) => h.hay.toLowerCase().includes(w))).sort((a, b) => Number(b.label.toLowerCase().startsWith(words[0])) - Number(a.label.toLowerCase().startsWith(words[0]))).slice(0, 12) : index.slice(0, 6)
  useEffect(() => { ref.current?.showModal() }, [])
  const open = (h?: Hit) => { if (h) { onClose(); go(h.to) } }
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label="Search" className="mx-auto mt-[8vh] w-[min(40rem,calc(100vw-1.5rem))] rounded-xl border-2 border-ink bg-card p-0 text-ink backdrop:bg-[#0d1627]/60">
      <div className="flex items-center gap-2 border-b-[1.5px] border-line pl-4 pr-2">
        <Search size={20} aria-hidden /><input autoFocus aria-label="Search modules, labs and terms" placeholder="Search modules, labs and terms" className="h-14 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-mute" value={q} onChange={(e) => { setQ(e.target.value); setAt(0) }}
          onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, hits.length - 1)) } if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)) } if (e.key === 'Enter') open(hits[at]) }} />
        <button onClick={onClose} className="grid size-11 place-items-center rounded" aria-label="Close search"><X size={20} /></button>
      </div>
      <ul className="max-h-[60vh] overflow-y-auto p-2">
        {hits.map((h, i) => <li key={h.to + h.label}><button onClick={() => open(h)} onMouseEnter={() => setAt(i)} className={cx('flex min-h-11 w-full items-center justify-between gap-4 rounded-md px-3 py-1.5 text-left leading-tight', i === at && 'bg-sunk')}><span className="font-semibold">{h.label}</span><span className="shrink-0 text-right text-[0.92rem] text-mute">{h.sub}</span></button></li>)}
        {!hits.length && <li className="p-4 text-mute">Nothing matches "{q}". Try a shorter word, such as "token" or "cache".</li>}
      </ul>
    </dialog>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const p = useProgress()
  const { pathname, search } = useLocation()
  const [finding, setFinding] = useState(false)
  const [menu, setMenu] = useState(false)
  const drawer = useRef<HTMLDialogElement>(null)
  const dark = currentTheme(p) === 'dark'
  useEffect(() => applyTheme(p), [p])
  useEffect(() => {
    const s = new URLSearchParams(search).get('s')
    if (s) requestAnimationFrame(() => document.getElementById(s)?.scrollIntoView())
    else window.scrollTo(0, 0)
  }, [pathname, search])
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input,textarea,select')
      if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); setFinding(true) }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])
  useEffect(() => { if (menu) drawer.current?.showModal() }, [menu])
  const home = pathname === '/'
  return (
    <div className="min-h-dvh">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">Skip to content</a>
      <header className="sticky top-0 z-30 border-b-[1.5px] border-line bg-paper">
        <div className="mx-auto flex h-16 max-w-[96rem] items-center gap-1 px-2 sm:gap-2 sm:px-5">
          <button className="grid size-11 shrink-0 place-items-center rounded lg:hidden" onClick={() => setMenu(true)} aria-label="Open menu"><Menu /></button>
          <Link to="/" className="mr-auto whitespace-nowrap font-display text-xl font-extrabold tracking-tight">API Design</Link>
          <nav aria-label="Main" className="hidden items-center lg:flex">{PAGES.map(({ to, match, label }) => <Link key={to} to={to} aria-current={pathname.startsWith(match) ? 'page' : undefined} className={cx('flex h-16 items-center border-b-4 border-t-4 border-t-transparent px-3 font-semibold', pathname.startsWith(match) ? 'border-b-tape' : 'border-b-transparent text-mute hover:text-ink')}>{label}</Link>)}</nav>
          <button onClick={() => setFinding(true)} className="flex h-11 shrink-0 items-center gap-2 rounded-md px-3 text-mute hover:text-ink sm:border-[1.5px] sm:border-edge" aria-label="Search"><Search size={19} /><span className="hidden sm:inline">Search</span><kbd className="hidden font-sans text-sm sm:inline">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd></button>
          <button onClick={() => update(() => ({ theme: dark ? 'light' : 'dark' }))} className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-sunk" aria-label={dark ? 'Use light theme' : 'Use dark theme'}>{dark ? <Sun size={20} /> : <Moon size={20} />}</button>
        </div>
      </header>
      {menu && (
        <dialog ref={drawer} onClose={() => setMenu(false)} onClick={(e) => e.target === drawer.current && setMenu(false)} aria-label="Menu" className="m-0 h-dvh max-h-none w-[min(21rem,88vw)] overflow-y-auto border-r-2 border-ink bg-paper p-3 text-ink backdrop:bg-[#0d1627]/60">
          <div className="mb-2 flex items-center justify-between pl-3"><span className="font-display text-xl font-extrabold">API Design</span><button className="grid size-11 place-items-center" onClick={() => setMenu(false)} aria-label="Close menu"><X /></button></div>
          <ul className="mb-3 border-b-[1.5px] border-line pb-3">{PAGES.map(({ to, label, Icon }) => <li key={to}><Link to={to} onClick={() => setMenu(false)} className="flex min-h-11 items-center gap-3 rounded-md px-3 font-semibold hover:bg-sunk"><Icon size={19} />{label}</Link></li>)}</ul>
          <Nav onGo={() => setMenu(false)} />
        </dialog>
      )}
      <div className="mx-auto max-w-[96rem] lg:flex">
        {!home && <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-72 shrink-0 overflow-y-auto border-r-[1.5px] border-line px-3 pt-4 lg:block"><Nav /></aside>}
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">{children}</main>
      </div>
      <footer className="border-t-[1.5px] border-line px-5 py-8 text-center text-[0.97rem] text-mute">Copyright 2026, made by Xavier Francisco</footer>
      {finding && <SearchBox onClose={() => setFinding(false)} />}
    </div>
  )
}
