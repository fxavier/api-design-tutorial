import { Link, useSearchParams } from 'react-router'
import { CATEGORIES, GLOSSARY } from '../content/glossary.ts'
import { moduleBySlug } from '../lib/content.ts'
import { Choice } from '../components/ui.tsx'

export default function Glossary() {
  const [sp, set] = useSearchParams()
  const q = sp.get('q') ?? '', cat = sp.get('c') ?? 'All'
  const put = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v && v !== 'All') n.set(k, v); else n.delete(k); set(n, { replace: true }) }
  const words = q.toLowerCase().trim()
  const rows = GLOSSARY.filter((g) => (cat === 'All' || g.cat === cat) && (!words || `${g.term} ${g.aka?.join(' ') ?? ''} ${g.def}`.toLowerCase().includes(words)))
    .sort((a, b) => Number(b.term.toLowerCase().startsWith(words)) - Number(a.term.toLowerCase().startsWith(words)) || a.term.localeCompare(b.term))
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8 lg:py-12">
      <h1 className="text-[clamp(2.2rem,5vw,3.4rem)] font-extrabold">Glossary</h1>
      <div className="mt-6 space-y-4">
        <label className="block"><span className="mb-1 block font-semibold">Find a term</span><input type="search" className="field text-lg" value={q} onChange={(e) => put('q', e.target.value)} /></label>
        <Choice label="Topic" value={cat} onChange={(v) => put('c', v)} options={['All', ...CATEGORIES].map((id) => ({ id, label: id }))} />
        <p className="text-mute" role="status">{rows.length} of {GLOSSARY.length} terms</p>
      </div>
      <dl className="mt-4 divide-y divide-line border-t-2 border-ink">
        {rows.map((g) => { const m = moduleBySlug(g.module); return <div key={g.term} className="grid gap-x-8 gap-y-1 py-4 sm:grid-cols-[13rem_1fr]"><dt className="font-display text-lg font-bold leading-tight">{g.term}</dt><dd>{g.def} {m && <Link className="link" to={`/m/${m.slug}`}>{m.title}</Link>}</dd></div> })}
      </dl>
      {!rows.length && <p className="py-8">No term matches "{q}" in {cat === 'All' ? 'the glossary' : cat}. <button className="link" onClick={() => set({}, { replace: true })}>Clear the search</button></p>}
    </div>
  )
}
