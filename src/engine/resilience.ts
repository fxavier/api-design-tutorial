import { rng } from './protocols.ts'

export type Jitter = 'none' | 'full'
export function backoff(attempt: number, base: number, cap: number, jitter: Jitter, rand: () => number): number {
  const exp = Math.min(cap, base * 2 ** attempt)
  return jitter === 'none' ? exp : rand() * exp
}
/** Many clients fail at t=0 and retry; returns retries per 100 ms bucket. */
export function retryStorm(clients: number, jitter: Jitter, seed = 7): number[] {
  const r = rng(seed)
  const buckets = new Array<number>(80).fill(0)
  for (let c = 0; c < clients; c++) {
    let t = 0
    for (let a = 0; a < 4; a++) {
      t += backoff(a, 500, 8000, jitter, r)
      const b = Math.floor(t / 100)
      if (b < buckets.length) buckets[b]++
    }
  }
  return buckets
}

export function errorBudget(sloPct: number, days: number, requests: number) {
  const bad = 1 - sloPct / 100
  return { minutes: days * 24 * 60 * bad, failures: Math.floor(requests * bad + 1e-6) }
}
/** Availability of a call that needs every dependency. */
export const chained = (sloPct: number, deps: number) => (sloPct / 100) ** deps * 100

/** Page through a list, newest first, while `inserts` new rows arrive before page 2. */
export function pageThrough(mode: 'offset' | 'cursor', total: number, size: number, inserts: number) {
  const old = Array.from({ length: total }, (_, i) => total - i)
  const page1 = old.slice(0, size)
  const now = [...Array.from({ length: inserts }, (_, i) => total + inserts - i), ...old]
  const last = page1[page1.length - 1]
  const page2 = mode === 'offset' ? now.slice(size, size * 2) : now.filter((x) => x < last).slice(0, size)
  return { page1, page2, duplicates: page2.filter((x) => page1.includes(x)) }
}
