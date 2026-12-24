---
title: Testing the contract
part: 8
minutes: 12
summary: Unit tests prove your code does what you think. Contract tests prove that your consumers can still rely on you.
---
## A pyramid for APIs

| Test | Question | Speed |
|---|---|---|
| Unit | Is the rule right? | Milliseconds |
| Integration | Does it work with a real database? | Seconds |
| Contract | Does the API match what was promised? | Seconds |
| End to end | Does the most important journey work? | Minutes, so keep few |

## Two kinds of contract test

**Provider side.** Check every response against the OpenAPI file, and let a tool generate strange requests from it. [Schemathesis](https://schemathesis.readthedocs.io/) sends empty strings, huge numbers and missing fields, and reports every undocumented status code.

**Consumer-driven.** Each consumer records what it actually uses, and the provider replays these expectations in its own pipeline. [Pact](https://docs.pact.io/) is the best-known tool. You learn that nobody reads `legacySku` before you remove it.

:::seq Consumer-driven contracts
Web app > Pact broker: "I call `GET /orders/{id}` and read `id`, `status`"
Order service > Pact broker: Fetch all consumers' expectations
Order service > Order service: Replay them against the real code
Order service > Pact broker: Publish the result
Web app > Pact broker: May I deploy?
Web app < Pact broker: Yes, compatible with production
:::

## Real dependencies in tests

```java Spring Boot with Testcontainers
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Testcontainers
class PlaceOrderTest {
    @Container @ServiceConnection
    static PostgreSQLContainer<?> db = new PostgreSQLContainer<>("postgres:17");

    @LocalServerPort int port;

    @Test
    void sameKeyCreatesOneOrder() throws Exception {
        String key = UUID.randomUUID().toString();
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var calls = Collections.nCopies(20, (Callable<Integer>) () -> placeOrder(key));
            for (var status : pool.invokeAll(calls)) {
                assertThat(status.get()).isIn(201, 409);
            }
        }
        assertThat(countOrders()).isEqualTo(1);
    }
}
```

An in-memory database would have passed this test while production failed, because `ON CONFLICT` and locking behave differently there. `placeOrder` and `countOrders` are small helpers left out here.

## What to test that people forget

- Another user's token on every endpoint that takes an id.
- The same idempotency key, concurrently.
- An unknown field and an unknown enum value, on the client side.
- A dependency that answers after 30 seconds, not only one that is down.
- An expired token, and one for a different audience.

## The pipeline

:::flow
Lint | Style guide on the OpenAPI file
Diff | No unannounced breaking change
Test | Unit, integration, contract
Canary | 5% of traffic, compare errors and p99
Release | Or roll back automatically
:::

:::interview Contract tests or end-to-end tests?
Mostly contract tests. End-to-end suites need every service running with matching data, so they are slow and fail for unrelated reasons, and teams learn to ignore them. Contract tests check each side separately against the same agreement and name the consumer that would break. Keep a handful of end-to-end tests for journeys that earn money, such as search, checkout and refund, and run them after deployment as smoke tests too.
:::

## Practice

:::exercise order Ship a change to the order API
Put the pipeline in order, with the cheapest checks first.
--step Lint the OpenAPI file against the style guide
--step Compare it with the main branch for breaking changes
--step Run unit and integration tests
--step Verify the consumers' contracts
--step Deploy to 5% of traffic and compare errors and p99
--step Release to everyone
--why Each step is more expensive than the one before, so mistakes should be caught as early as possible.
:::

:::exercise classify Which test finds it?
What is the cheapest test that would catch each bug?
--item Discount is calculated on the price including VAT => Unit test :: Pure arithmetic, no infrastructure needed.
--item `status` was renamed to `state` and the web app breaks => Contract test :: The web app's expectation mentions `status`.
--item The query uses an operator PostgreSQL does not support => Integration test :: Only the real database knows.
--item The endpoint returns 500 when `limit` is empty => Contract test :: Generated requests find undocumented statuses.
--item Two parallel requests create two orders => Integration test :: The race exists only with a real unique constraint.
--why Choose the lowest level that contains the bug. Anything higher finds it later and explains it worse.
:::

## Check yourself

:::quiz
? What does a consumer-driven contract contain?
- Everything the provider offers
+ Only what this consumer calls and reads
- The provider's database schema
- The consumer's source code
= That tells the provider exactly which changes would hurt and which would not.
? Why use a real PostgreSQL in tests rather than an in-memory database?
- It is faster
- It needs no setup
+ SQL features and locking behave as in production
- It has more memory
= Tools such as Testcontainers start one in seconds.
? Your end-to-end suite fails one time in five without a real bug. What is the greatest risk?
- It uses too much disk space
- It covers too much
- It is too easy to read
+ People stop believing it
= A test that is ignored protects nothing. Fix it or replace it with contract tests.
:::
