---
title: GraphQL in production
part: 3
slides: 21
minutes: 12
summary: The client writes the query, so the client controls your workload. Put limits in place before you publish the endpoint.
---
## The N+1 problem

Twenty products, each with reviews, each with an author. Written naively, that is one read for the list, twenty for reviews and one per review for authors.

:::seq The same query, batched
Client > GraphQL: 20 products with reviews and authors
GraphQL > Database: 1. `SELECT ... LIMIT 20`
GraphQL > Database: 2. `WHERE product_id = ANY(...)`
GraphQL > Database: 3. `WHERE user_id = ANY(...)`
Client < GraphQL: One response, three reads
:::

A [[DataLoader]] collects the ids requested during one tick and fetches them together. Create one loader **per request**. A shared loader would cache one user's data and hand it to another.

```ts DataLoader, one per request
export const createLoaders = (db: Db) => ({
  reviewsByProduct: new DataLoader<string, Review[]>(async (ids) => {
    const rows = await db.reviews.findByProductIds([...ids])
    const groups = Map.groupBy(rows, (r) => r.productId)
    return ids.map((id) => groups.get(id) ?? []) // same order and length as ids
  }),
})
```

## Limits every endpoint needs

:::note slide "Avoid deeply nested queries, implement query depth limits"
Depth is necessary but not sufficient. `products(first: 1000) { reviews(first: 1000) { body } }` is only three levels deep and asks for a million objects. Add a **cost** limit that multiplies page sizes, and a maximum for `first`.
:::

| Limit | Stops |
|---|---|
| Depth | Cycles: product, reviews, product, reviews... |
| Cost | Wide queries, before they run |
| Page size | `first: 1000000` |
| Timeout | Whatever the others missed |
| Alias and batch limits | A hundred login attempts in one request |

That last row matters: aliases let one HTTP request try `a1: login(...) a2: login(...)` and so on, so a limiter that counts requests sees only one. Rate limit by cost, not by request.

## Persisted queries

If only your own apps use the endpoint, register their queries at build time and accept nothing else. The client sends an id and the server runs a query it already knows. This removes arbitrary queries altogether, and allows `GET` requests that a CDN can cache.

## Authorization belongs below GraphQL

An order can be reached through `order(id:)`, `me { orders }` and `product { recentOrders }`. If each resolver checks access, one will eventually forget. Put the check in the domain service that loads orders, so every path goes through it.

## Status codes and monitoring

GraphQL often answers `200` with errors inside. The [GraphQL over HTTP](https://graphql.github.io/graphql-over-http/draft/) draft adds `application/graphql-response+json`, which lets servers use 4xx for requests that never ran. Either way, monitor by operation name and by error code, because the HTTP status tells you little.

:::note tip About turning off introspection
It hides the map from casual visitors, but it is not a security control: error messages and app bundles reveal the schema too. Turn it off on public endpoints if you like, and still enforce authorization and limits.
:::

:::interview Your GraphQL API gets slow at peak. How do you investigate?
Group latency by operation name, not by endpoint, and find the few operations that dominate. Trace one: many short, identical queries mean N+1 and a missing DataLoader. One long query means a missing index. If cost is high but the shape is legitimate, lower page sizes or split the operation with `@defer` where it is supported. Check whether a client was released recently, since a new query is a new workload you never tested.
:::

## Practice

:::exercise classify Which control stops it?
Match each abusive query with the control that stops it first.
--item `product { reviews { product { reviews { ... } } } }`, 30 levels deep => Depth limit :: Cycles in the graph allow endless nesting.
--item `products(first: 50) { reviews(first: 50) { author { name } } }` => Cost limit :: It is shallow, but asks for thousands of objects.
--item 200 aliased `login` mutations in one request => Alias limit :: One request, two hundred password guesses.
--item A competitor scripts new queries against your mobile endpoint => Persisted queries :: Only registered operations are executed.
--item A signed-in shopper reads `order(id: "ord_1002")` of someone else => Authorization in the service :: The query is cheap and well-formed. It is simply not allowed.
--why Limits control how much work a query makes. They say nothing about whether the caller may see the answer.
:::

## Check yourself

:::quiz
? Why must a DataLoader be created per request?
- It is faster to create than to reuse
+ Its cache could give one user's data to another
- GraphQL allows only one per process
- It holds a database lock
= The loader remembers results. Shared between users, that memory becomes a leak.
? A query is three levels deep and returns a million objects. Which limit catches it?
- Depth
- TLS
- CORS
+ Cost
= Cost multiplies page sizes along the path. Depth alone lets it through.
? Where should "may this user see this order?" be decided?
+ In the domain service that loads orders
- In every resolver
- In the client
- At the CDN
= There are many paths to an order in a graph, and one place that all of them share.
:::
