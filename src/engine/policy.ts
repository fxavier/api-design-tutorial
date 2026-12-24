export type Role = 'admin' | 'catalog-editor' | 'support' | 'customer'
export type Action = 'read' | 'update' | 'refund' | 'delete'
export type Subject = { id: string; role: Role; region: string; mfa: boolean }
export type Order = { id: string; owner: string; region: string; amount: number; acl: Record<string, Action[]> }
export type Env = { hour: number }
export type Decision = { model: 'RBAC' | 'ABAC' | 'ACL'; allow: boolean; why: string }

export const ROLE_PERMISSIONS: Record<Role, Action[]> = {
  admin: ['read', 'update', 'refund', 'delete'],
  support: ['read', 'update', 'refund'],
  'catalog-editor': [],
  customer: [],
}

export function rbac(s: Subject, a: Action): Decision {
  const allow = ROLE_PERMISSIONS[s.role].includes(a)
  return { model: 'RBAC', allow, why: allow ? `Role "${s.role}" grants orders:${a}` : `Role "${s.role}" does not grant orders:${a}. RBAC alone cannot see who owns the order.` }
}

export function abac(s: Subject, a: Action, o: Order, e: Env): Decision {
  const d = (allow: boolean, why: string): Decision => ({ model: 'ABAC', allow, why })
  if (a === 'delete') return d(false, 'Explicit deny: orders are never deleted, for audit reasons')
  if (s.id === o.owner && a === 'read') return d(true, 'subject.id == order.owner')
  if (s.role === 'support' || s.role === 'admin') {
    if (s.region !== o.region) return d(false, `subject.region (${s.region}) != order.region (${o.region})`)
    if (a === 'refund' && o.amount > 200 && !s.mfa) return d(false, 'Refunds above €200 need subject.mfa == true')
    if (a === 'refund' && (e.hour < 8 || e.hour >= 18)) return d(false, `Refunds only from 08:00 to 18:00, now it is ${e.hour}:00`)
    return d(true, 'Same region, and every condition for this action holds')
  }
  return d(false, 'No rule matched: deny by default')
}

export function acl(s: Subject, a: Action, o: Order): Decision {
  const list = o.acl[s.id]
  const allow = list?.includes(a) ?? false
  return { model: 'ACL', allow, why: allow ? `${o.id} lists ${s.id} with "${a}"` : list ? `${o.id} lists ${s.id}, but only with ${list.join(', ')}` : `${s.id} is not on the list of ${o.id}` }
}
