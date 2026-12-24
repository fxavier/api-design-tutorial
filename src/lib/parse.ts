/** Turns a module file into typed blocks. The format is documented in README.md. */
export type Question = { q: string; options: { text: string; ok: boolean }[]; why: string }
export type Message = { from: string; to: string; text: string; kind: 'call' | 'reply' | 'lost' }
export type Rule = { label: string; re: RegExp; must: boolean }
export type Exercise = { id: string; title: string; scenario: string; why: string } & (
  | { kind: 'write'; lang: string; start: string; rules: Rule[]; hint: string; solution: string }
  | { kind: 'classify'; items: { text: string; bucket: string; why: string }[]; buckets: string[] }
  | { kind: 'order'; steps: string[] }
)
export type NoteKind = 'tip' | 'warn' | 'slide' | 'case'
export type Block =
  | { t: 'h'; level: 2 | 3; text: string; id: string }
  | { t: 'p'; text: string }
  | { t: 'list'; ordered: boolean; items: string[] }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'code'; tabs: { lang: string; title: string; code: string }[] }
  | { t: 'note'; kind: NoteKind; title: string; blocks: Block[] }
  | { t: 'seq'; title: string; actors: string[]; messages: Message[] }
  | { t: 'flow'; title: string; steps: { title: string; text: string }[] }
  | { t: 'widget'; id: string; arg: string }
  | { t: 'quiz'; questions: Question[] }
  | { t: 'exercise'; ex: Exercise }
  | { t: 'interview'; q: string; blocks: Block[] }
export type Module = { slug: string; n: number; title: string; part: number; slides: string; minutes: number; summary: string; blocks: Block[] }

export const slugify = (s: string) => s.toLowerCase().replace(/`/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function parseModule(slug: string, raw: string): Module {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw.replace(/\r\n/g, '\n'))
  if (!m) throw new Error(`${slug}: missing front matter`)
  const meta = Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]))
  return { slug: slug.replace(/^\d+-/, ''), n: Number.parseInt(slug, 10), title: meta.title, part: Number(meta.part), slides: meta.slides ?? '', minutes: Number(meta.minutes), summary: meta.summary, blocks: parseBlocks(m[2], slug) }
}

export function parseBlocks(src: string, ctx: string): Block[] {
  const lines = src.split('\n')
  const out: Block[] = []
  const fail = (msg: string, i: number): never => { throw new Error(`${ctx}, line ${i + 1}: ${msg}`) }
  let i = 0
  while (i < lines.length) {
    const l = lines[i]
    if (!l.trim()) { i++; continue }
    const h = /^(##|###) (.+)$/.exec(l)
    if (h) { out.push({ t: 'h', level: h[1].length as 2 | 3, text: h[2], id: slugify(h[2]) }); i++; continue }
    if (l.startsWith('```')) {
      const [, lang, title] = /^```(\S*)\s*(.*)$/.exec(l)!
      const body: string[] = []
      for (i++; lines[i] !== '```'; i++) { if (i >= lines.length) fail('unclosed code fence', i); body.push(lines[i]) }
      i++
      const tab = title.startsWith('+')
      const entry = { lang, title: title.replace(/^\+\s*/, ''), code: body.join('\n') }
      const prev = out.at(-1)
      if (tab && prev?.t === 'code') prev.tabs.push(entry)
      else out.push({ t: 'code', tabs: [entry] })
      continue
    }
    if (l.startsWith(':::')) {
      const start = i
      const [, name, rest] = /^:::(\w+)\s*(.*)$/.exec(l) ?? fail(`bad directive "${l}"`, i)
      const body: string[] = []
      for (i++; lines[i] !== ':::'; i++) { if (i >= lines.length) fail(`unclosed :::${name}`, start); body.push(lines[i]) }
      i++
      out.push(directive(name, rest.trim(), body, `${ctx}, line ${start + 1}`))
      continue
    }
    if (l.startsWith('|')) {
      const rows: string[][] = []
      for (; lines[i]?.startsWith('|'); i++) if (!/^\|[\s:|-]+\|$/.test(lines[i])) rows.push(lines[i].slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|')))
      if (rows.some((r) => r.length !== rows[0].length)) fail('table rows have different widths', i)
      out.push({ t: 'table', head: rows[0], rows: rows.slice(1) })
      continue
    }
    const li = /^(-|\d+\.) /.exec(l)
    if (li) {
      const items: string[] = []
      for (; /^(-|\d+\.) /.test(lines[i] ?? ''); i++) items.push(lines[i].replace(/^(-|\d+\.) /, ''))
      out.push({ t: 'list', ordered: li[1] !== '-', items })
      continue
    }
    const p: string[] = []
    for (; lines[i]?.trim() && !/^(##|```|:::|\||- |\d+\. )/.test(lines[i]); i++) p.push(lines[i])
    if (!p.length) fail(`cannot read "${l}"`, i)
    out.push({ t: 'p', text: p.join(' ') })
  }
  return out
}

function directive(name: string, arg: string, body: string[], ctx: string): Block {
  const bad = (m: string): never => { throw new Error(`${ctx}: ${m}`) }
  if (name === 'note') {
    const [kind, ...t] = arg.split(' ')
    if (!['tip', 'warn', 'slide', 'case'].includes(kind)) bad(`unknown note kind ${kind}`)
    return { t: 'note', kind: kind as NoteKind, title: t.join(' '), blocks: parseBlocks(body.join('\n'), ctx) }
  }
  if (name === 'interview') return { t: 'interview', q: arg, blocks: parseBlocks(body.join('\n'), ctx) }
  if (name === 'widget') { const [id, ...a] = arg.split(' '); return { t: 'widget', id, arg: a.join(' ') } }
  const rows = body.filter((x) => x.trim())
  if (name === 'flow') return { t: 'flow', title: arg, steps: rows.map((r) => { const [title, text = ''] = r.split(' | '); return { title, text } }) }
  if (name === 'seq') {
    const actors: string[] = []
    const messages = rows.map((r): Message => {
      const m = /^(.+?) (>|<|x) (.+?): (.+)$/.exec(r) ?? bad(`bad message "${r}"`)
      const [, a, op, b, text] = m
      for (const x of [a, b]) if (!actors.includes(x)) actors.push(x)
      return op === '<' ? { from: b, to: a, text, kind: 'reply' } : { from: a, to: b, text, kind: op === 'x' ? 'lost' : 'call' }
    })
    return { t: 'seq', title: arg, actors, messages }
  }
  if (name === 'quiz') {
    const questions: Question[] = []
    for (const r of rows) {
      const v = r.slice(2)
      const q = questions.at(-1)
      if (r.startsWith('? ')) questions.push({ q: v, options: [], why: '' })
      else if (r.startsWith('+ ') || r.startsWith('- ')) q!.options.push({ text: v, ok: r[0] === '+' })
      else if (r.startsWith('= ')) q!.why = v
      else bad(`bad quiz line "${r}"`)
    }
    return { t: 'quiz', questions }
  }
  if (name === 'exercise') {
    const [kind, ...t] = arg.split(' ')
    const title = t.join(' ')
    const base = { id: slugify(title), title }
    const first = body.findIndex((x) => x.startsWith('--'))
    const scenario = body.slice(0, first).join('\n').trim()
    const parts: { key: string; arg: string; text: string }[] = []
    for (const r of body.slice(first)) {
      const m = /^--(start|check|forbid|hint|solution|why|item|step)\s*(.*)$/.exec(r)
      if (m) parts.push({ key: m[1], arg: m[2], text: '' })
      else parts.at(-1)!.text += (parts.at(-1)!.text ? '\n' : '') + r
    }
    const one = (k: string) => parts.find((p) => p.key === k)
    const why = one('why')?.arg ?? ''
    if (kind === 'order') return { t: 'exercise', ex: { ...base, kind, scenario, why, steps: parts.filter((p) => p.key === 'step').map((p) => p.arg) } }
    if (kind === 'classify') {
      const items = parts.filter((p) => p.key === 'item').map((p) => { const [, text, bucket, w] = /^(.+?) => (.+?) :: (.+)$/.exec(p.arg) ?? bad(`bad item "${p.arg}"`); return { text, bucket, why: w } })
      return { t: 'exercise', ex: { ...base, kind, scenario, why, items, buckets: [...new Set(items.map((x) => x.bucket))].sort() } }
    }
    if (kind !== 'write') bad(`unknown exercise kind ${kind}`)
    const rules = parts.filter((p) => p.key === 'check' || p.key === 'forbid').map((p): Rule => {
      const [, label, re, flags] = /^(.+?) :: \/(.+)\/([a-z]*)$/.exec(p.arg) ?? bad(`bad rule "${p.arg}"`)
      return { label, re: new RegExp(re, flags), must: p.key === 'check' }
    })
    return { t: 'exercise', ex: { ...base, kind: 'write', scenario, why, lang: one('start')?.arg || 'http', start: one('start')?.text.trimEnd() ?? '', rules, hint: one('hint')?.arg ?? '', solution: one('solution')?.text.trim() ?? bad('no solution') } }
  }
  return bad(`unknown directive ${name}`)
}

export const checkRules = (rules: Rule[], text: string) => rules.map((r) => ({ label: r.label, ok: r.re.test(text) === r.must }))
