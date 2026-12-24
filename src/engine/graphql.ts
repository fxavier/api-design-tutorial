import type { Store } from './store.ts'

/** A deliberately small GraphQL executor: operations, arguments, aliases, variables and nesting. No fragments or directives. */
type Val = { t: 'var'; name: string } | { t: 'lit'; v: unknown } | { t: 'list'; v: Val[] } | { t: 'obj'; v: Record<string, Val> }
export type Sel = { alias: string; name: string; args: Record<string, Val>; sub: Sel[] }
export type Operation = { kind: 'query' | 'mutation'; sel: Sel[] }

export function parse(src: string): Operation {
  const toks = src.replace(/#[^\n]*/g, '').match(/"(?:[^"\\\n]|\\.)*"|-?\d+(?:\.\d+)?|\.\.\.|[A-Za-z_]\w*|[{}()[\]:$!=@]|[^\s,]/g) ?? []
  let i = 0
  const err = (m: string): never => { throw new Error(`Syntax Error: ${m}`) }
  const eat = (x: string) => { if (toks[i] !== x) err(`Expected "${x}", found ${toks[i] ? `"${toks[i]}"` : '<EOF>'}.`); i++ }
  const name = () => (/^[A-Za-z_]/.test(toks[i] ?? '') ? toks[i++] : err(`Expected Name, found ${toks[i] ? `"${toks[i]}"` : '<EOF>'}.`))
  const value = (): Val => {
    const x = toks[i]
    if (x === undefined) return err('Unexpected <EOF>.')
    if (x === '$') { i++; return { t: 'var', name: name() } }
    if (x === '[') { i++; const v: Val[] = []; while (toks[i] !== ']') v.push(value()); i++; return { t: 'list', v } }
    if (x === '{') { i++; const v: Record<string, Val> = {}; while (toks[i] !== '}') { const k = name(); eat(':'); v[k] = value() } i++; return { t: 'obj', v } }
    i++
    if (x[0] === '"' || /^-?\d/.test(x) || /^(true|false|null)$/.test(x)) return { t: 'lit', v: JSON.parse(x) }
    if (/^[A-Za-z_]/.test(x)) return { t: 'lit', v: x }
    return err(`Unexpected "${x}".`)
  }
  const selection = (): Sel[] => {
    eat('{')
    const out: Sel[] = []
    while (toks[i] !== '}') {
      if (toks[i] === undefined) err('Expected "}", found <EOF>.')
      if (toks[i] === '...' || toks[i] === '@') err('Fragments and directives are not supported in this playground.')
      let n = name()
      const alias = n
      if (toks[i] === ':') { i++; n = name() }
      const args: Record<string, Val> = {}
      if (toks[i] === '(') { i++; while (toks[i] !== ')') { const k = name(); eat(':'); args[k] = value() } i++ }
      out.push({ alias, name: n, args, sub: toks[i] === '{' ? selection() : [] })
    }
    i++
    if (!out.length) err('Expected Name, found "}".')
    return out
  }
  let kind: Operation['kind'] = 'query'
  if (toks[i] !== '{') {
    const k = name()
    if (k !== 'query' && k !== 'mutation') err(`Unexpected Name "${k}".`)
    kind = k as Operation['kind']
    if (toks[i] !== '(' && toks[i] !== '{') name()
    if (toks[i] === '(') { while (toks[i] !== ')') { if (toks[i] === undefined) err('Expected ")".'); i++ } i++ }
  }
  const sel = selection()
  if (i < toks.length) err(`Unexpected "${toks[i]}". Send one operation at a time.`)
  return { kind, sel }
}

type F = { type?: string; list?: boolean; db?: boolean; args?: string[] }
/** db: the resolver needs its own database read. */
export const SCHEMA: Record<string, Record<string, F>> = {
  Query: { product: { type: 'Product', db: true, args: ['id'] }, products: { type: 'Product', list: true, db: true, args: ['first', 'category'] }, me: { type: 'User', db: true } },
  Mutation: { addReview: { type: 'AddReviewPayload', db: true, args: ['input'] } },
  Product: { id: {}, name: {}, category: {}, priceCents: {}, stock: {}, reviews: { type: 'Review', list: true, db: true, args: ['first'] } },
  Review: { id: {}, rating: {}, body: {}, author: { type: 'User', db: true }, product: { type: 'Product', db: true } },
  User: { id: {}, name: {}, orders: { type: 'Order', list: true, db: true, args: ['first'] } },
  Order: { id: {}, status: {}, totalCents: {}, items: { type: 'OrderItem', list: true, db: true } },
  OrderItem: { quantity: {}, product: { type: 'Product', db: true } },
  AddReviewPayload: { review: { type: 'Review' }, userErrors: { type: 'UserError', list: true } },
  UserError: { field: {}, message: {} },
}
export const SDL = `type Query {
  product(id: ID!): Product
  products(first: Int = 10, category: String): [Product!]!
  me: User            # needs a token
}
type Mutation {
  addReview(input: AddReviewInput!): AddReviewPayload!
}
type Product {
  id: ID!  name: String!  category: String!
  priceCents: Int!  stock: Int!
  reviews(first: Int = 10): [Review!]!
}
type Review { id: ID! rating: Int! body: String! author: User! product: Product! }
type User { id: ID! name: String! orders(first: Int = 10): [Order!]! }
type Order { id: ID! status: String! totalCents: Int! items: [OrderItem!]! }
type OrderItem { quantity: Int! product: Product! }
input AddReviewInput { productId: ID! rating: Int! body: String! }
type AddReviewPayload { review: Review userErrors: [UserError!]! }`

export const MAX_DEPTH = 7
export const MAX_COST = 500

export const depth = (sel: Sel[]): number => 1 + Math.max(0, ...sel.map((s) => (s.sub.length ? depth(s.sub) : 0)))
/** Each object costs 1, multiplied by the page size of every list above it. */
export function cost(sel: Sel[], type: string, vars: Record<string, unknown>, mult = 1): number {
  return sel.reduce((sum, s) => {
    const f = SCHEMA[type]?.[s.name]
    if (!f?.type) return sum
    const a = s.args.first
    const n = f.list ? Number(a ? resolve(a, vars) : 10) || 10 : 1
    return sum + mult * n + cost(s.sub, f.type, vars, mult * n)
  }, 0)
}
function resolve(v: Val, vars: Record<string, unknown>): unknown {
  if (v.t === 'var') return vars[v.name]
  if (v.t === 'list') return v.v.map((x) => resolve(x, vars))
  if (v.t === 'obj') return Object.fromEntries(Object.entries(v.v).map(([k, x]) => [k, resolve(x, vars)]))
  return v.v
}
function validate(sel: Sel[], type: string, errors: string[]) {
  for (const s of sel) {
    if (s.name === '__typename') continue
    const f = SCHEMA[type][s.name]
    if (!f) { errors.push(`Cannot query field "${s.name}" on type "${type}".`); continue }
    for (const a of Object.keys(s.args)) if (!f.args?.includes(a)) errors.push(`Unknown argument "${a}" on field "${type}.${s.name}".`)
    if (f.type && !s.sub.length) errors.push(`Field "${s.name}" of type "${f.type}" must have a selection of subfields.`)
    if (!f.type && s.sub.length) errors.push(`Field "${s.name}" must not have a selection since it is a scalar.`)
    if (f.type) validate(s.sub, f.type, errors)
  }
}

export type GqlStats = { depth: number; cost: number; naiveReads: number; batchedReads: number }
export type GqlResult = { status: number; body: { data?: unknown; errors?: { message: string; path?: (string | number)[]; extensions?: { code: string } }[] }; stats?: GqlStats }

export function execute(store: Store, userId: string | null, src: string, variables: Record<string, unknown> = {}): GqlResult {
  const refuse = (messages: string[], code: string, stats?: GqlStats): GqlResult => ({ status: 400, body: { errors: messages.map((message) => ({ message, extensions: { code } })) }, stats })
  let op: Operation
  try { op = parse(src) } catch (e) { return refuse([(e as Error).message], 'GRAPHQL_PARSE_FAILED') }
  const root = op.kind === 'query' ? 'Query' : 'Mutation'
  const invalid: string[] = []
  validate(op.sel, root, invalid)
  if (invalid.length) return refuse(invalid, 'GRAPHQL_VALIDATION_FAILED')
  const stats: GqlStats = { depth: depth(op.sel), cost: cost(op.sel, root, variables), naiveReads: 0, batchedReads: 0 }
  if (stats.depth > MAX_DEPTH) return refuse([`Query depth ${stats.depth} exceeds the limit of ${MAX_DEPTH}.`], 'QUERY_TOO_DEEP', stats)
  if (stats.cost > MAX_COST) return refuse([`Query cost ${stats.cost} exceeds the limit of ${MAX_COST}. Ask for smaller pages.`], 'QUERY_TOO_EXPENSIVE', stats)

  const errors: NonNullable<GqlResult['body']['errors']> = []
  const batches = new Set<string>()
  const user = (id: string) => store.users.find((u) => u.id === id)
  const product = (id: unknown) => store.products.find((p) => p.id === id) ?? null
  const field = (type: string, name: string, parent: any, a: Record<string, any>): unknown => {
    const first = Math.max(0, Number(a.first ?? 10))
    switch (`${type}.${name}`) {
      case 'Query.product': return product(a.id)
      case 'Query.products': return store.products.filter((p) => !a.category || p.category === a.category).slice(0, first)
      case 'Query.me': if (!userId) throw new Error('UNAUTHENTICATED'); return user(userId)
      case 'Product.reviews': return store.reviews.filter((r) => r.productId === parent.id).slice(0, first)
      case 'Review.author': return user(parent.userId)
      case 'Review.product': case 'OrderItem.product': return product(parent.productId)
      case 'User.orders': return store.orders.filter((o) => o.userId === parent.id).slice(0, first)
      case 'Mutation.addReview': {
        if (!userId) throw new Error('UNAUTHENTICATED')
        const { productId, rating, body } = (a.input ?? {}) as { productId?: string; rating?: number; body?: string }
        const userErrors: { field: string; message: string }[] = []
        if (!product(productId)) userErrors.push({ field: 'productId', message: 'Product does not exist' })
        if (!Number.isInteger(rating) || rating! < 1 || rating! > 5) userErrors.push({ field: 'rating', message: 'Must be a whole number from 1 to 5' })
        if (!body?.trim()) userErrors.push({ field: 'body', message: 'Must not be empty' })
        if (userErrors.length) return { review: null, userErrors }
        const review = { id: `rev_${store.reviews.length + 1}`, productId: productId!, userId, rating: rating!, body: body! }
        store.reviews.push(review)
        return { review, userErrors: [] }
      }
      default: return parent[name]
    }
  }
  const run = (sel: Sel[], type: string, parent: unknown, path: (string | number)[], shape: string): Record<string, unknown> => {
    const out: Record<string, unknown> = {}
    for (const s of sel) {
      if (s.name === '__typename') { out[s.alias] = type; continue }
      const f = SCHEMA[type][s.name]
      const args = Object.fromEntries(Object.entries(s.args).map(([k, v]) => [k, resolve(v, variables)]))
      const here = [...path, s.alias]
      const key = `${shape}.${s.alias}`
      if (f.db) { stats.naiveReads++; batches.add(key) }
      try {
        const v = field(type, s.name, parent, args)
        if (!f.type || v === null || v === undefined) out[s.alias] = v ?? null
        else if (f.list) out[s.alias] = (v as unknown[]).map((x, n) => run(s.sub, f.type!, x, [...here, n], key))
        else out[s.alias] = run(s.sub, f.type, v, here, key)
      } catch (e) {
        const code = (e as Error).message
        out[s.alias] = null
        errors.push({ message: code === 'UNAUTHENTICATED' ? 'Sign in to use this field.' : code, path: here, extensions: { code } })
      }
    }
    return out
  }
  const data = run(op.sel, root, {}, [], root)
  stats.batchedReads = batches.size
  return { status: 200, body: { data, ...(errors.length ? { errors } : {}) }, stats }
}
