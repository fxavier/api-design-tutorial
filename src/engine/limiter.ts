export type Algorithm = 'fixed' | 'sliding-log' | 'sliding-counter' | 'token-bucket'
export const ALGORITHMS: { id: Algorithm; name: string; note: string }[] = [
  { id: 'fixed', name: 'Fixed window', note: 'One counter per window. Cheapest, but allows up to twice the limit around a window edge.' },
  { id: 'sliding-log', name: 'Sliding log', note: 'Stores every timestamp. Exact, but memory grows with the limit.' },
  { id: 'sliding-counter', name: 'Sliding counter', note: 'Weights the previous window. Two counters, close to exact.' },
  { id: 'token-bucket', name: 'Token bucket', note: 'Refills steadily and lets a full bucket be spent as a burst.' },
]

/** Decide each arrival (ms, ascending) under `limit` requests per `windowMs`. */
export function decide(alg: Algorithm, arrivals: number[], limit: number, windowMs: number): boolean[] {
  if (alg === 'fixed') {
    const counts = new Map<number, number>()
    return arrivals.map((t) => {
      const w = Math.floor(t / windowMs)
      const c = counts.get(w) ?? 0
      if (c >= limit) return false
      counts.set(w, c + 1)
      return true
    })
  }
  if (alg === 'sliding-log') {
    let log: number[] = []
    return arrivals.map((t) => {
      log = log.filter((x) => x > t - windowMs)
      if (log.length >= limit) return false
      log.push(t)
      return true
    })
  }
  if (alg === 'sliding-counter') {
    const counts = new Map<number, number>()
    return arrivals.map((t) => {
      const w = Math.floor(t / windowMs)
      const elapsed = (t % windowMs) / windowMs
      const cur = counts.get(w) ?? 0
      if ((counts.get(w - 1) ?? 0) * (1 - elapsed) + cur + 1 > limit) return false
      counts.set(w, cur + 1)
      return true
    })
  }
  let tokens = limit
  let last = 0
  return arrivals.map((t) => {
    tokens = Math.min(limit, tokens + ((t - last) * limit) / windowMs)
    last = t
    if (tokens < 1 - 1e-9) return false
    tokens -= 1
    return true
  })
}

export type Pattern = 'steady' | 'edge' | 'burst'
export function traffic(p: Pattern, windowMs: number): number[] {
  if (p === 'steady') return Array.from({ length: 36 }, (_, i) => Math.round((i * windowMs) / 12))
  if (p === 'edge') return [...Array.from({ length: 10 }, (_, i) => windowMs * 0.9 + i * windowMs * 0.009), ...Array.from({ length: 10 }, (_, i) => windowMs * 1.005 + i * windowMs * 0.009)].map(Math.round)
  return [0, 1.4, 2.2].flatMap((s) => Array.from({ length: 14 }, (_, i) => Math.round(s * windowMs + i * windowMs * 0.012)))
}

/** Highest number of accepted requests inside any window-long interval. */
export function peak(arrivals: number[], ok: boolean[], windowMs: number): number {
  const acc = arrivals.filter((_, i) => ok[i])
  return Math.max(0, ...acc.map((t) => acc.filter((x) => x >= t && x < t + windowMs).length))
}
