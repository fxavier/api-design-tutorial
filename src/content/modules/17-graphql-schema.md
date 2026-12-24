---
title: Designing a GraphQL schema
part: 3
slides: 1, 21
minutes: 14
summary: A GraphQL schema is a typed graph of your domain. Model what clients think in, not what your tables look like.
---
## Three operations, one endpoint

Clients send a **query** to read, a **mutation** to write and a **subscription** to be told. The response has the same shape as the request, which is why there is no [[over-fetching]].

:::widget graphql
:::

## Good schema habits

| Slide says | In practice |
|---|---|
| Keep schemas small | Expose what screens need, not every column. You can add later |
| Use meaningful naming | `addReview`, `cancelOrder`: business verbs, not `updateOrder(status:)` |
| Use input types for mutations | One `input` argument that can grow without breaking callers |

```graphql Poor
type Mutation {
  updateProduct(id: ID!, name: String, price: Float, stock: Int, category: String): Boolean
}
type Product { id: ID, reviews: [Review] }
```
```graphql + Better
type Mutation {
  changeProductPrice(input: ChangeProductPriceInput!): ChangeProductPricePayload!
}
input ChangeProductPriceInput { productId: ID!  priceCents: Int! }
type ChangeProductPricePayload { product: Product  userErrors: [UserError!]! }
type UserError { field: [String!]  message: String! }

type Product {
  id: ID!
  reviews(first: Int! = 10, after: String): ReviewConnection!
}
```

## Nullability is a design decision

`String!` promises never to be null. If resolving it fails anyway, the error removes the nearest nullable parent, and that can blank a whole page. Make a field non-null when it lives in the same row as its parent. Keep it nullable when it comes from another service that might be down.

## Pagination and errors

Lists use [connections](https://graphql.org/learn/pagination/): `edges`, `node`, `cursor` and `pageInfo`. They look verbose, but they give you cursors and room for data about the relationship.

Errors come in two kinds. Unexpected ones, such as a crashed service, go into the top-level `errors`. Expected ones, such as an invalid rating, are part of the domain: return them as `userErrors` in the payload, typed and easy to display.

:::note tip There is no /v2
GraphQL APIs evolve by adding fields and marking old ones with `@deprecated(reason: "...")`. Because clients name each field they use, you can measure exactly who still reads the old one.
:::

```java Spring for GraphQL
@Controller
class ProductGraph {
    @QueryMapping
    Product product(@Argument String id) { return catalog.find(id); }

    @BatchMapping // one call for all products on the page, not one per product
    Map<Product, List<Review>> reviews(List<Product> products) {
        return reviews.latestFor(products);
    }

    @MutationMapping
    AddReviewPayload addReview(@Argument AddReviewInput input, @AuthenticationPrincipal Jwt user) {
        return reviews.add(user.getSubject(), input);
    }
}
```

:::interview When is GraphQL the wrong choice?
When there is one client and simple screens, because you pay for a schema, cost control and caching work without using the flexibility. When most traffic is cacheable public content, where REST and a CDN are cheaper. For file transfer. And when the team would expose tables one to one: that is remote database access with extra steps. A small backend for frontend often solves the same problem.
:::

## Practice

:::exercise write Design a mutation
Write the SDL for letting a shopper cancel an order with a reason. Follow the conventions above: one `input`, a payload type, and typed user errors. `UserError` already exists.
--start graphql
type Mutation {
  updateOrder(id: ID, status: String): Boolean
}
--check The mutation is `cancelOrder` with one non-null input :: /cancelOrder\s*\(\s*input:\s*CancelOrderInput!\s*\)/
--check It returns a non-null payload :: /cancelOrder[\s\S]*?\)\s*:\s*CancelOrderPayload!/
--check The input has a required `orderId: ID!` :: /input\s+CancelOrderInput\s*\{[^}]*orderId:\s*ID!/
--check The input carries a `reason` :: /input\s+CancelOrderInput\s*\{[^}]*reason:\s*\w+/
--check The payload returns a nullable `order` :: /type\s+CancelOrderPayload\s*\{[^}]*order:\s*Order(?!!)/
--check The payload lists `userErrors` :: /type\s+CancelOrderPayload\s*\{[^}]*userErrors:\s*\[UserError!\]!/
--hint `order` is nullable because there is no order to return when the cancellation is refused.
--solution
type Mutation {
  cancelOrder(input: CancelOrderInput!): CancelOrderPayload!
}

input CancelOrderInput {
  orderId: ID!
  reason: CancellationReason!
}

type CancelOrderPayload {
  order: Order
  userErrors: [UserError!]!
}

enum CancellationReason { CHANGED_MIND ORDERED_BY_MISTAKE TOO_SLOW }
--why `cancelOrder` states the intent, so it can have its own permission, rules and metrics.
:::

## Check yourself

:::quiz
? Reviews come from a separate service that is sometimes down. How should the field be typed?
- `reviews: [Review!]!`
+ Nullable, so a failure does not remove the product
- As a string of JSON
- It should not be in the schema
= A failing non-null field removes its parent as well. Nullable contains the damage.
? Why give a mutation a single `input` argument?
- GraphQL allows only one argument
- It makes the query run faster
+ New optional fields can be added without breaking callers
- It hides the data from logs
= Input types evolve like any other type and are easy to pass as one variable.
? A shopper submits a rating of 9. Where does the error belong?
- HTTP status 500
- The top-level `errors` only
- The server log only
+ In `userErrors`, inside the payload
= It is an expected outcome the client must show next to the field.
:::
