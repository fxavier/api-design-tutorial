---
title: Choosing a protocol
part: 2
slides: 1, 3, 15
minutes: 12
summary: Six factors decide it, and most systems need more than one answer. Decide per edge, not per company.
---
## Six factors

| Factor | The question to ask |
|---|---|
| Interaction pattern | Request and response, a stream, or fire and forget? |
| Performance | What is the latency budget, and who spends it? |
| Client compatibility | Browser, mobile, partner or legacy system? |
| Payload | Small and frequent, or large and rare? |
| Security | Who is on the other side, and what sits between? |
| Developer experience | Can the consumer start in ten minutes? |

Client compatibility usually decides first, because it is the only factor you cannot change. You can tune performance, but you cannot install a gRPC stack at a partner that has only a spreadsheet and an HTTP library.

:::widget chooser
:::

## Side by side

| | REST | GraphQL | gRPC | Messaging |
|---|---|---|---|---|
| Contract | OpenAPI | SDL schema | `.proto` | AsyncAPI |
| HTTP caching | Built in | Needs work | No | Not applicable |
| Browser | Direct | Direct | Through a proxy | No |
| Over-fetching | Possible | Solved by the client | Possible | Not applicable |
| Main operational risk | Chatty clients | Expensive queries | Load balancing, tooling | Duplicates, backlog |
| Learning curve | Low | Medium | Medium | High |

:::note slide "GraphQL: minimal round trips"
Fewer round trips for the **client**. On the server, one query can trigger hundreds of database reads if you do nothing about it. The work moves, it does not vanish. [GraphQL in production](#/m/graphql-in-production) shows how to control it.
:::

## Baobab's map

:::seq One order across four protocols
Mobile app > API gateway: GraphQL, one query for the screen
API gateway > Order service: gRPC `PlaceOrder`
Order service > Inventory: gRPC `Reserve`, 300 ms deadline
Order service > Broker: Event `order.paid`
Partner system > API gateway: REST `GET /v1/orders`
:::

Each edge has its own reason: screens need varied shapes, services need speed and types, email and the warehouse must not slow checkout, and partners need something they already know.

:::note tip Fewer is better
Every protocol adds tooling, monitoring and people who understand it. With three services and one team, REST plus one queue is almost always enough. Add another only when you can name the problem it solves.
:::

:::interview Your team wants to move all REST APIs to gRPC for performance. What do you say?
Ask for the measurement. In most systems, serialisation is a few percent of latency, while database time and sequential calls are the rest. Migrate the two or three internal hot paths where a profile shows a benefit, keep REST at the edge, and account for the cost: proxies, balancing, monitoring and training. Suggest cheaper wins first, such as connection reuse, batching and compression.
:::

## Practice

:::exercise classify One answer per edge
Choose the best fit for each new requirement.
--item A courier company must fetch shipment data from its old ERP => REST :: The partner needs only HTTP and JSON.
--item Pricing is called 40 times per page by the catalogue service => gRPC :: Internal, frequent and latency-sensitive. Batch the calls as well.
--item Loyalty points are added after each paid order => Messaging :: Checkout must not wait for loyalty or fail with it.
--item Web, iOS, Android and a smart TV show different product details => GraphQL :: One schema, four different selections.
--item A public list of shop opening hours, cached worldwide => REST :: A cacheable GET at the CDN hardly touches your servers.
--item Search indexing follows every product change => Messaging :: The index may lag a second behind, and more consumers can join later.
--why Decide on who is calling and whether they must wait. Technology preferences come last.
:::

## Check yourself

:::quiz
? Which factor can you least influence after choosing?
- Payload size
+ What your clients are able to run
- Server latency
- Documentation quality
= Everything else can be improved on your side.
? What is the strongest argument for REST on a public, read-heavy endpoint?
- It is older
- It has no versions
- It is always faster than gRPC
+ Caches along the path can answer without reaching you
= GET with `Cache-Control` works in browsers, CDNs and proxies with no custom code.
? Three services, one team, moderate traffic. What is a sensible start?
+ REST, plus one queue for work that can wait
- gRPC, GraphQL and Kafka from day one
- WebSockets everywhere
- One protocol per service
= Every protocol has a running cost. Add one when a named problem calls for it.
:::
