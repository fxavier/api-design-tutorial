import { useId, useState, type ReactNode } from 'react'
import { Check, Copy, X } from 'lucide-react'
import { highlight } from '../lib/highlight.tsx'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

const METHOD: Record<string, string> = { GET: 'text-get', HEAD: 'text-get', QUERY: 'text-get', POST: 'text-post', PUT: 'text-put', PATCH: 'text-patch', DELETE: 'text-del', OPTIONS: 'text-mute' }
export const Method = ({ m }: { m: string }) => <span className={cx('font-mono text-sm font-bold', METHOD[m] ?? 'text-ink')}>{m}</span>

export function CopyButton({ text, className }: { text: string; className?: string }) {
  const [state, set] = useState<'idle' | 'ok' | 'fail'>('idle')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); set('ok') } catch { set('fail') }
    setTimeout(() => set('idle'), 1600)
  }
  return (
    <button onClick={copy} className={cx('inline-flex min-h-9 items-center gap-1.5 rounded px-2 text-sm', className)} aria-label="Copy code">
      {state === 'ok' ? <Check size={15} /> : <Copy size={15} />}
      <span aria-live="polite">{state === 'ok' ? 'Copied' : state === 'fail' ? 'Copy blocked' : 'Copy'}</span>
    </button>
  )
}

export function Code({ code, lang, className }: { code: string; lang: string; className?: string }) {
  return <pre tabIndex={0} className={cx('code overflow-x-auto p-4', className)}><code>{highlight(code, lang)}</code></pre>
}

export function CodeTabs({ tabs }: { tabs: { lang: string; title: string; code: string }[] }) {
  const [at, set] = useState(0)
  const cur = tabs[at]
  return (
    <figure className="code my-6 overflow-hidden rounded-lg">
      <figcaption className="flex items-center justify-between gap-2 border-b border-white/15 pl-4 pr-1 font-sans">
        {tabs.length > 1 ? (
          <div role="tablist" aria-label="Language" className="-ml-2 flex overflow-x-auto">
            {tabs.map((t, i) => (
              <button key={t.title} role="tab" aria-selected={i === at} onClick={() => set(i)} className={cx('min-h-10 whitespace-nowrap border-b-[3px] px-2.5 text-sm', i === at ? 'border-tape font-semibold' : 'border-transparent opacity-75 hover:opacity-100')}>{t.title}</button>
            ))}
          </div>
        ) : <span className="py-1.5 text-sm opacity-85">{cur.title || cur.lang}</span>}
        <CopyButton text={cur.code} className="shrink-0 opacity-85 hover:opacity-100" />
      </figcaption>
      <Code code={cur.code} lang={cur.lang} />
    </figure>
  )
}

export function Tabs({ items, value, onChange, label }: { items: { id: string; label: string }[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b-[1.5px] border-line">
      {items.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === value} onClick={() => onChange(t.id)} className={cx('-mb-[1.5px] min-h-11 whitespace-nowrap border-b-4 px-3', t.id === value ? 'border-tape font-bold' : 'border-transparent text-mute hover:text-ink')}>{t.label}</button>
      ))}
    </div>
  )
}

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  const name = useId()
  return (
    <fieldset>
      <legend className="mb-1 text-[0.95rem] font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label key={o.id} className={cx('flex min-h-10 cursor-pointer items-center rounded-md border-[1.5px] px-3 text-[0.95rem] leading-tight has-focus-visible:outline-3 has-focus-visible:outline-tape', o.id === value ? 'border-act bg-act font-semibold text-onact' : 'border-edge bg-card hover:border-ink')}>
            <input type="radio" className="sr-only" name={name} checked={o.id === value} onChange={() => onChange(o.id)} />{o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-start gap-3 py-1.5">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="mt-0.5 flex h-6 w-10 shrink-0 items-center rounded-full border-[1.5px] border-edge bg-sunk p-0.5 peer-checked:justify-end peer-checked:border-act peer-checked:bg-act peer-focus-visible:outline-3 peer-focus-visible:outline-tape"><span className={cx('size-4 rounded-full', checked ? 'bg-onact' : 'bg-edge')} /></span>
      <span className="leading-snug"><span className="font-semibold">{label}</span>{hint && <span className="block text-[0.95rem] text-mute">{hint}</span>}</span>
    </label>
  )
}

export function Slider({ label, value, min, max, step = 1, unit = '', onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="flex justify-between gap-3 text-[0.95rem]"><span className="font-semibold">{label}</span><span className="tabular-nums">{value.toLocaleString('en')}{unit}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-8 w-full accent-[var(--act)]" />
    </label>
  )
}

export function Verdict({ ok, title, children }: { ok: boolean; title: string; children?: ReactNode }) {
  return (
    <div role="status" className={cx('flex gap-3 rounded-lg border-2 bg-card p-4', ok ? 'border-get' : 'border-del')}>
      <span className={cx('mt-0.5 shrink-0', ok ? 'text-get' : 'text-del')}>{ok ? <Check strokeWidth={3} aria-hidden /> : <X strokeWidth={3} aria-hidden />}</span>
      <div className="min-w-0"><p className="font-bold">{title}</p>{children && <div className="text-[0.98rem]">{children}</div>}</div>
    </div>
  )
}

export function CheckList({ items }: { items: { name: string; ok: boolean; detail: string }[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((c, i) => (
        <li key={i} className="flex gap-3 py-2">
          <span className={cx('mt-1 shrink-0', c.ok ? 'text-get' : 'text-del')}>{c.ok ? <Check size={18} strokeWidth={3} aria-label="Passed" /> : <X size={18} strokeWidth={3} aria-label="Failed" />}</span>
          <span className="min-w-0"><span className="font-semibold">{c.name}</span> <span className="text-mute [overflow-wrap:anywhere]">{c.detail}</span></span>
        </li>
      ))}
    </ul>
  )
}

/** Shared frame for every simulator: controls on the left, outcome on the right. */
export function Tool({ title, intro, controls, children }: { title: string; intro: string; controls: ReactNode; children: ReactNode }) {
  return (
    <section className="panel my-6 overflow-hidden" aria-label={title}>
      <header className="border-b-[1.5px] border-line px-4 py-3 sm:px-5"><h3 className="text-xl">{title}</h3><p className="mt-1 max-w-[70ch] text-[0.98rem] text-mute">{intro}</p></header>
      <div className="grid lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="space-y-4 border-b-[1.5px] border-line p-4 sm:p-5 lg:border-b-0 lg:border-r-[1.5px]">{controls}</div>
        <div className="min-w-0 space-y-4 bg-paper/60 p-4 sm:p-5">{children}</div>
      </div>
    </section>
  )
}
