---
title: What an API really is
part: 1
slides: 0, 1, 7
minutes: 10
summary: An API is a contract between programs that do not know each other's internals. Everything else in this course is about keeping that contract.
---
## A contract, not an endpoint

An API tells a client three things: which requests it may make, how to make them, and what answers to expect. The server can be rewritten in another language overnight, and as long as those three stay true, no client notices.

:::seq One request, one contract
Client > API: `GET /v1/products/prd_1`
API > Server: A valid, authorised call
API < Server: Domain data
Client < API: `200 OK` and JSON
:::

That indirection buys two properties you will rely on constantly:

- **Abstraction.** Callers see `priceCents`, not the three tables and the currency service behind it.
- **A service boundary.** Teams can deploy on each side of the line without a meeting.

## The cost of a public contract

A contract is cheap to add to and expensive to take from. Once a partner parses a field, that field is yours to maintain. This is often called [[Hyrum's law]]: with enough users, every observable behaviour will be depended on by somebody, including the order of a list you never promised to sort.

:::note case The field nobody documented
Baobab once returned products in insertion order. A partner used "first item" as "newest item". Adding an index changed the order and broke their homepage. The fix was not a rollback but an explicit, documented `sort` parameter with a stated default.
:::

## Three styles you will meet

| Style | You think in | Good first choice for |
|---|---|---|
| REST | Resources and HTTP methods | Public and partner APIs, web and mobile backends |
| GraphQL | A typed graph and queries over it | Many screens that need different shapes of the same data |
| gRPC | Procedures defined in `.proto` files | Calls between your own services |

They are not rivals. Baobab exposes REST to partners, a GraphQL endpoint to its own apps, and gRPC between services. [Choosing a protocol](#/m/choosing-a-protocol) compares them properly.

## Try the contract

Send the requests below and look at what the API promises each time: a status, headers and a body.

:::widget rest read
:::

:::interview What makes an API good, beyond "it works"?
A strong answer names the consumer first. The API is predictable (the same idea always looks the same), hard to misuse (unsafe retries and typos are rejected), and evolvable (there is a rule for what may change without a new version). Then give one trade-off you made, such as returning less data by default to keep the freedom to change it.
:::

## Practice

:::exercise classify Contract or implementation detail?
Baobab is about to publish its product API. Decide what belongs in the contract and what must stay private.
--item `priceCents` is a whole number of euro cents => Contract :: Clients do arithmetic with it, so type and unit are promises.
--item Products are stored in PostgreSQL => Implementation detail :: Storage can change without any client noticing.
--item An unknown product id returns 404 => Contract :: Clients branch on status codes.
--item The service is written in Quarkus => Implementation detail :: The language is invisible over HTTP.
--item Results are sorted by name unless `sort` is sent => Contract :: If you do not state the order, someone will still depend on it.
--item The primary key is a bigint sequence => Implementation detail :: Expose an opaque id such as `prd_1`, so you can change keys and do not reveal volumes.
--why Write down everything a client can observe. What you leave unstated becomes an accidental promise.
:::

## Check yourself

:::quiz
? The team rewrites the product service from Java to Go. What should API clients have to change?
+ Nothing
- Their HTTP library
- Their JSON parsing code
- The base URL
= The contract did not change, so neither do the clients. That is what the abstraction is for.
? Which change is most likely to break an existing client?
- Adding a new optional response field
- Adding a new endpoint
+ Renaming a response field
- Making the response faster
= Clients read fields by name. Adding is usually safe, renaming and removing are not.
? Why expose `prd_1` instead of the database key 1?
- It compresses better
- JSON cannot hold integers
- HTTP requires text ids
+ It keeps key strategy and record counts private
= An opaque id lets you migrate storage and avoids telling competitors how many products or orders you have.
:::
