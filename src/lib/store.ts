import { useSyncExternalStore } from 'react'

export type Progress = { done: Record<string, boolean>; quiz: Record<string, { right: number; total: number }>; ex: Record<string, boolean>; last: string | null; theme: 'light' | 'dark' | null }
const KEY = 'baobab-api-design'
const empty: Progress = { done: {}, quiz: {}, ex: {}, last: null, theme: null }

function load(): Progress {
  try { return { ...empty, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return empty }
}
let state = load()
const subs = new Set<() => void>()
export function update(fn: (p: Progress) => Partial<Progress>) {
  state = { ...state, ...fn(state) }
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* private mode: progress lasts for this visit only */ }
  subs.forEach((f) => f())
}
export const useProgress = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)
export const resetProgress = () => update((p) => ({ ...empty, theme: p.theme }))

const system = () => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
export const currentTheme = (p: Progress) => p.theme ?? system()
export function applyTheme(p: Progress) {
  document.documentElement.classList.toggle('dark', currentTheme(p) === 'dark')
}
