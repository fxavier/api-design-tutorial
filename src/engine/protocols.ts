import { utf8 } from './crypto.ts'

/** Deterministic PRNG so a simulation can be replayed with the same seed. */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Transport = 'tcp' | 'udp' | 'quic'
export type Packet = { n: number; stream: number; sent: number; attempts: number; arrived: number | null; delivered: number | null }
export const ONE_WAY = 25
export const RTO = 200
export const GAP = 10

/** The first transmissions lose the same packets in every mode, so the modes are comparable. */
export function transmit(mode: Transport, count: number, lossPct: number, seed: number): Packet[] {
  const r = rng(seed)
  const lost = Array.from({ length: count }, () => r() * 100 < lossPct)
  const retry = rng(seed + 1)
  const packets = lost.map((isLost, i): Packet => {
    let attempts = 1
    if (isLost && mode !== 'udp') do attempts++; while (retry() * 100 < lossPct && attempts < 6)
    const arrived = isLost && mode === 'udp' ? null : i * GAP + (attempts - 1) * RTO + ONE_WAY
    return { n: i + 1, stream: i % 2, sent: i * GAP, attempts, arrived, delivered: arrived }
  })
  if (mode === 'udp') return packets
  const high = [0, 0]
  for (const p of packets) {
    const k = mode === 'tcp' ? 0 : p.stream // TCP orders the whole connection, QUIC each stream
    high[k] = Math.max(high[k], p.arrived!)
    p.delivered = high[k]
  }
  return packets
}

/** HEADERS: rough HTTP/1.1 request + response headers with cookies. Adjustable assumption, not a measurement. */
export const HEADERS = 1400
export type RealtimeRow = { name: string; requestsPerMin: number; wastedPct: number; avgLatencyMs: number; overheadKBPerMin: number }
export function realtimeCost(o: { clients: number; pollSeconds: number; eventsPerMin: number }): RealtimeRow[] {
  const polls = (60 / o.pollSeconds) * o.clients
  // Poisson arrivals: chance that a polling interval contains no event.
  const empty = Math.exp((-o.eventsPerMin * o.pollSeconds) / 60)
  const pushes = o.eventsPerMin * o.clients
  return [
    { name: 'Short polling', requestsPerMin: polls, wastedPct: empty * 100, avgLatencyMs: (o.pollSeconds * 1000) / 2 + 25, overheadKBPerMin: (polls * HEADERS) / 1024 },
    { name: 'Long polling', requestsPerMin: pushes, wastedPct: 0, avgLatencyMs: 25, overheadKBPerMin: (pushes * HEADERS) / 1024 },
    { name: 'Server-sent events', requestsPerMin: 0, wastedPct: 0, avgLatencyMs: 25, overheadKBPerMin: (pushes * 8) / 1024 },
    { name: 'WebSocket', requestsPerMin: 0, wastedPct: 0, avgLatencyMs: 25, overheadKBPerMin: (pushes * 4) / 1024 },
  ]
}

export type ExchangeType = 'direct' | 'fanout' | 'topic'
export type Binding = { queue: string; key: string }
/** AMQP 0-9-1 topic match: * is exactly one word, # is zero or more words. */
export function topicMatch(pattern: string, key: string): boolean {
  const p = pattern.split('.')
  const k = key === '' ? [] : key.split('.')
  const go = (i: number, j: number): boolean => {
    if (i === p.length) return j === k.length
    if (p[i] === '#') return go(i + 1, j) || (j < k.length && go(i, j + 1))
    return j < k.length && (p[i] === '*' || p[i] === k[j]) && go(i + 1, j + 1)
  }
  return go(0, 0)
}
export function route(type: ExchangeType, bindings: Binding[], key: string): string[] {
  const hit = bindings.filter((b) => type === 'fanout' || (type === 'direct' ? b.key === key : topicMatch(b.key, key)))
  return [...new Set(hit.map((b) => b.queue))]
}

export type ProtoProduct = { id: string; name: string; priceCents: number; inStock: boolean; tags: string[] }
export type Field = { label: string; bytes: number[] }
function varint(n: number): number[] {
  const out: number[] = []
  let v = BigInt(n)
  while (v > 127n) { out.push(Number(v & 127n) | 128); v >>= 7n }
  return [...out, Number(v)]
}
/** Real protobuf wire format for: string id=1; string name=2; int64 price_cents=3; bool in_stock=4; repeated string tags=5; */
export function encodeProduct(p: ProtoProduct): Field[] {
  const str = (no: number, s: string) => { const b = [...utf8(s)]; return [(no << 3) | 2, ...varint(b.length), ...b] }
  const out: Field[] = []
  if (p.id) out.push({ label: 'id = 1', bytes: str(1, p.id) })
  if (p.name) out.push({ label: 'name = 2', bytes: str(2, p.name) })
  if (p.priceCents) out.push({ label: 'price_cents = 3', bytes: [3 << 3, ...varint(p.priceCents)] })
  if (p.inStock) out.push({ label: 'in_stock = 4', bytes: [4 << 3, 1] })
  for (const t of p.tags) out.push({ label: 'tags = 5', bytes: str(5, t) })
  return out
}
