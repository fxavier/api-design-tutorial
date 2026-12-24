import { parseModule } from './parse.ts'

const files = import.meta.glob<string>('../content/modules/*.md', { query: '?raw', import: 'default', eager: true })
export const MODULES = Object.entries(files)
  .map(([path, raw]) => parseModule(path.split('/').pop()!.replace('.md', ''), raw))
  .sort((a, b) => a.n - b.n)
export { PARTS } from '../content/parts.ts'
export const EXERCISES = MODULES.flatMap((m) => m.blocks.flatMap((b) => (b.t === 'exercise' ? [{ module: m, ex: b.ex }] : [])))
export const moduleBySlug = (slug?: string) => MODULES.find((m) => m.slug === slug)
