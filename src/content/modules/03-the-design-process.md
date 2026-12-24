---
title: From user story to contract
part: 1
slides: 4, 5
minutes: 14
summary: Start from what people need to do, set the boundaries, then write the contract before the code.
---
## Four questions before any endpoint

:::flow
Use cases | Who does what, and why?
Scope | What will this API refuse to do?
Performance | How many calls, how fast?
Security | Whose data, and what if it leaks?
:::

For the checkout API, Baobab wrote:

1. **Use cases.** A shopper places an order, tracks it, and cancels it before it ships.
2. **Scope.** Orders only. Payments and stock belong to other services.
3. **Performance.** 300 orders per minute at peak, reads ten times that, p95 under 300 ms.
4. **Security.** Orders contain addresses. Only the owner and support staff in the same region may read them.

The answers already shape the API. "Cancel before it ships" is a state rule, so it needs a `409`. "Ten times more reads" suggests caching. "Same region" rules out plain roles, as [Access models](#/m/access-models) will show.

## Three ways in

| Approach | Starts from | Strength | Risk |
|---|---|---|---|
| Top-down | Workflows and requirements | The API fits what users do | May promise what the data cannot support |
| Bottom-up | Existing tables and services | Quick to build | Leaks the database schema into the contract |
| Contract-first | The API description itself | Teams work in parallel against one file | Needs discipline to keep file and code in step |

These are not mutually exclusive. **Recommendation:** go top-down to find the operations, then contract-first to write them. Look at the existing data only to check feasibility.

## The contract file

[OpenAPI](https://spec.openapis.org/oas/latest.html) describes an HTTP API in YAML or JSON. Version 3.2 is current. It arrived in September 2025 and is compatible with 3.1, so check your tools before moving, not your documents.

```yaml openapi.yaml
openapi: 3.1.1
info: { title: Baobab Orders, version: 1.0.0 }
paths:
  /orders/{orderId}/cancellation:
    post:
      operationId: cancelOrder
      summary: Cancel an order that has not shipped
      parameters:
        - { name: orderId, in: path, required: true, schema: { type: string } }
      responses:
        "200":
          description: The cancelled order
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Order" }
        "409":
          description: The order has already shipped
          content:
            application/problem+json:
              schema: { $ref: "#/components/schemas/Problem" }
```

From this one file you get a mock server for the frontend, request validation, client code and documentation, all before the first line of the service exists.

```bash Work from the contract
npx @redocly/cli lint openapi.yaml          # style and correctness
npx @stoplight/prism-cli mock openapi.yaml  # a fake server in seconds
```

:::note warn Generated from code is not contract-first
Annotating controllers and exporting OpenAPI gives you documentation of what you built. It cannot tell you that you built the wrong thing. If you go that way, review the exported file in every pull request and fail the build on breaking changes.
:::

:::interview How would you start designing an API for a new product?
Interview two or three future consumers and write their jobs as sentences. Turn the nouns into candidate resources and the verbs into state changes. Set limits: volumes, latency, data sensitivity. Draft an OpenAPI file, mock it, and let a consumer build against the mock for a day. The complaints you hear on that day are the cheapest you will ever get.
:::

## Practice

:::exercise order Contract-first, step by step
Baobab wants a returns API. Put the work in contract-first order.
--step Write down the use cases with the support team
--step Agree on scope, volumes and who may see a return
--step Draft the OpenAPI file and review it with consumers
--step Publish a mock server generated from the file
--step Build the service and the app in parallel
--step Run contract tests against the real service in CI
--why The review happens while a change still costs one line of YAML.
:::

:::exercise write Describe an endpoint in OpenAPI
Write the path item for listing a shopper's orders: `GET /orders`, with `operationId: listOrders`, an optional integer query parameter `limit` with a maximum of 50, and responses for success and for a missing token.
--start yaml
paths:
  /orders:
    # your operation here
--check A `get` operation under `/orders` :: /\/orders:\s*\n\s+(#.*\n\s+)?get:/
--check `operationId` is `listOrders` :: /operationId:\s*listOrders/
--check `limit` is a query parameter :: /name:\s*limit[\s\S]*in:\s*query|in:\s*query[\s\S]*name:\s*limit/
--check It is an integer with a maximum of 50 :: /type:\s*integer[\s\S]*maximum:\s*50|maximum:\s*50[\s\S]*type:\s*integer/
--check Success is described :: /["']?200["']?:/
--check The missing token is described :: /["']?401["']?:/
--hint Parameters are a list, and each has `name`, `in` and `schema`.
--solution
paths:
  /orders:
    get:
      operationId: listOrders
      parameters:
        - name: limit
          in: query
          schema: { type: integer, minimum: 1, maximum: 50, default: 20 }
      responses:
        "200":
          description: A page of the caller's orders
        "401":
          description: Missing or invalid token
--why A stated maximum is a promise and a protection: nobody can ask for a million rows.
:::

## Check yourself

:::quiz
? What is the main weakness of designing bottom-up?
- It is slow to build
+ The contract ends up mirroring the database
- It needs a mock server
- It cannot use HTTP
= Tables get split, merged and renamed. If the API copies them, every migration becomes a breaking change.
? The frontend team is blocked because the backend is not ready. What does contract-first offer?
- A faster database
- Permission to skip tests
+ A mock server generated from the agreed file
- A reason to merge the two teams
= Both sides build against the same description and meet at the end.
? "Peak is 300 orders per minute, reads are ten times that." Why write it down during design?
- To choose a programming language
- OpenAPI requires it
- To set the price of the API
+ It decides caching, limits and page sizes before they are hard to change
= Non-functional requirements shape the contract, not just the servers.
:::
