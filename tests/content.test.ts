import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { checkRules, parseBlocks, parseModule, type Block } from '../src/lib/parse.ts'
import { GLOSSARY, termByKey } from '../src/content/glossary.ts'
import { PARTS } from '../src/content/parts.ts'

const dir = new URL('../src/content/modules/', import.meta.url)
const files = readdirSync(dir).sort()
const raw = Object.fromEntries(files.map((f) => [f, readFileSync(new URL(f, dir), 'utf8')]))
const modules = files.map((f) => parseModule(f.replace('.md', ''), raw[f]))
const slugs = new Set(modules.map((m) => m.slug))
const widgets = [...readFileSync(new URL('../src/labs/widgets.tsx', import.meta.url), 'utf8').matchAll(/(\w+): \w+(?:Tool|Console)/g)].map((m) => m[1])

test('modules are numbered without gaps, and use known parts', () => {
  assert.deepEqual(modules.map((m) => m.n), modules.map((_, i) => i + 1))
  for (const m of modules) {
    assert.ok(m.title && m.summary && m.minutes > 0, m.slug)
    assert.ok(PARTS.some((p) => p.n === m.part), m.slug)
  }
})
test('every slide from the source folder is covered', () => {
  const used = new Set(modules.flatMap((m) => m.slides.split(',').map((x) => x.trim()).filter(Boolean).map(Number)))
  assert.deepEqual([...Array(42).keys()].filter((n) => !used.has(n)), [])
})
for (const m of modules) {
  test(`${m.n}. ${m.slug}`, () => {
    const flat = (bs: Block[]): Block[] => bs.flatMap((b) => [b, ...('blocks' in b ? flat(b.blocks) : [])])
    const blocks = flat(m.blocks)
    const ids = blocks.flatMap((b) => (b.t === 'h' ? [b.id] : b.t === 'exercise' ? [b.ex.id] : []))
    assert.equal(new Set(ids).size, ids.length, 'ids are unique')
    for (const need of ['quiz', 'exercise', 'interview'] as const) assert.ok(blocks.some((b) => b.t === need), `has ${need}`)
    for (const b of blocks) {
      if (b.t === 'widget') assert.ok(widgets.includes(b.id), `widget ${b.id}`)
      if (b.t === 'quiz') for (const q of b.questions) {
        assert.equal(q.options.filter((o) => o.ok).length, 1, q.q)
        assert.ok(q.options.length === 4 && q.why, q.q)
      }
      if (b.t !== 'exercise') continue
      const { ex } = b
      assert.ok(ex.why && ex.scenario, ex.title)
      parseBlocks(ex.scenario, ex.title)
      if (ex.kind === 'write') {
        assert.ok(ex.rules.length >= 3, ex.title)
        assert.deepEqual(checkRules(ex.rules, ex.solution).filter((r) => !r.ok), [], `solution of "${ex.title}" passes`)
        assert.ok(checkRules(ex.rules, ex.start).some((r) => !r.ok), `start of "${ex.title}" fails`)
        // Pasting the solution with Windows line endings or trailing blank lines must also pass.
        assert.ok(checkRules(ex.rules, ex.solution + '\n\n').every((r) => r.ok), `trailing lines in "${ex.title}"`)
      } else if (ex.kind === 'classify') assert.ok(ex.items.length >= 4 && ex.buckets.length >= 2, ex.title)
      else assert.ok(ex.steps.length >= 5 && new Set(ex.steps).size === ex.steps.length, ex.title)
    }
    const text = raw[files[m.n - 1]]
    for (const [, k] of text.matchAll(/\[\[([^\]|]+)/g)) assert.ok(termByKey(k), `glossary has "${k}"`)
    for (const [, s] of text.matchAll(/\]\(#\/m\/([\w-]+)/g)) assert.ok(slugs.has(s), `link to ${s}`)
    assert.ok(!text.includes('placeholder'), 'no leftovers')
  })
}
test('JSON samples parse', () => {
  for (const m of modules) for (const b of m.blocks) if (b.t === 'code') for (const c of b.tabs) if (c.lang === 'json') assert.doesNotThrow(() => JSON.parse(c.code), m.slug)
})
test('glossary entries are unique and point at modules', () => {
  assert.equal(new Set(GLOSSARY.map((g) => g.term)).size, GLOSSARY.length)
  for (const g of GLOSSARY) assert.ok(slugs.has(g.module), g.term)
})
