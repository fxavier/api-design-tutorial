---
title: Timeouts, retries and circuit breakers
part: 4
minutes: 12
summary: Every dependency will be slow one day. Decide beforehand how long you wait, how often you retry, and when you stop asking.
---
## Slow is worse than down

If Inventory refuses connections, checkout fails in a millisecond. If Inventory takes 30 seconds, every checkout thread waits, the pool empties, and pages that never touch Inventory go down too. This is a [[cascading failure]], and it always starts with a missing timeout.

:::flow Four layers, in this order
Timeout | Never wait for ever
Retry | Only if safe, only a few times
Circuit breaker | Stop calling what is broken
Fallback | Degrade instead of failing
:::

## Timeouts

Set a connect timeout and a request timeout on every client. Many defaults are infinite or far too long. Base the value on the p99 of the dependency plus some margin, and make sure the timeouts of inner calls fit inside those of outer ones.

## Retries that do not make it worse

Retry only when all three are true: the failure is temporary (`503`, `429`, a lost connection), the request is idempotent, and there is time left.

:::widget retry
:::

Retries multiply. If three layers each try 3 times, one click becomes 27 calls to the lowest service at the worst possible moment. Retry in **one** layer, and cap the total with a retry budget, for example at most 10% extra traffic.

## Circuit breaker

:::flow
Closed | Calls pass, failures are counted
Open | Calls fail at once, the dependency rests
Half-open | A few trial calls decide
:::

```java Quarkus (SmallRye Fault Tolerance)
@Timeout(300)
@Retry(maxRetries = 2, delay = 100, jitter = 100, retryOn = TemporaryFailure.class)
@CircuitBreaker(requestVolumeThreshold = 20, failureRatio = 0.5, delay = 5000)
@Fallback(fallbackMethod = "unknownStock")
public StockLevel stock(String productId) {
    return inventory.level(productId);
}

StockLevel unknownStock(String productId) {
    return StockLevel.unknown(productId); // the page says "Check availability at checkout"
}
```
```properties + Spring Boot (Resilience4j)
resilience4j.retry.instances.inventory.max-attempts=3
resilience4j.retry.instances.inventory.wait-duration=100ms
resilience4j.retry.instances.inventory.enable-exponential-backoff=true
resilience4j.retry.instances.inventory.enable-randomized-wait=true
resilience4j.circuitbreaker.instances.inventory.sliding-window-size=20
resilience4j.circuitbreaker.instances.inventory.failure-rate-threshold=50
resilience4j.circuitbreaker.instances.inventory.wait-duration-in-open-state=5s
```

## Bulkheads and load shedding

- **Bulkhead.** Give each dependency its own limited pool, so a slow one cannot use all the threads.
- **Load shedding.** When overloaded, answer `503` with `Retry-After` right away for less important work. Serving 80% of requests well beats serving 100% too late.

:::note case A fallback needs a business owner
When Inventory is down, may Baobab still sell? Engineering cannot answer that alone. The shop decided: show products as "availability confirmed by email", accept orders up to €100, and refuse larger ones. The breaker is code. The fallback is policy.
:::

:::interview Where would you put retries in a system with a gateway, three services and a database?
In one place per call chain, usually the caller nearest to the failure that knows the operation is idempotent. The gateway retries only connection failures on safe methods. Services pass on the remaining deadline and return a non-retryable error once their own attempts are spent, so the layers above do not multiply it. Add jitter, a retry budget, and a metric for retries as a share of traffic, because a rising share is an early sign of an incident.
:::

## Practice

:::exercise classify Retry it or not?
Checkout calls another service and gets the following. What should the client do?
--item `503` with `Retry-After: 2` on a `GET` => Retry with backoff :: Temporary, safe, and the server says when.
--item `422` on `POST /orders` => Do not retry :: The same body will fail again.
--item Timeout on `POST /payments` with an `Idempotency-Key` => Retry with backoff :: The key makes the repeat harmless.
--item Timeout on `POST /payments` without a key => Do not retry :: It may have gone through. Look up the state first.
--item `401` with an expired token => Refresh the token, then once more :: Repeating the same token is pointless.
--item Connection refused on `GET /products` => Retry with backoff :: The request never arrived, and it is a read.
--why Three questions: is it temporary, is it safe to repeat, and is anyone still waiting?
:::

## Check yourself

:::quiz
? Three layers each make up to 3 attempts. How many calls can reach the last service for one click?
- 3
- 9
+ 27
- 6
= Attempts multiply: 3 × 3 × 3. Retry in one layer only.
? Why add jitter to exponential backoff?
+ So clients that failed together do not return together
- To make the waits shorter
- To encrypt the retries
- To keep the connection open
= Without randomness, every wave arrives as concentrated as the first.
? What does an open circuit breaker do?
- Sends requests to a backup data centre
- Doubles the timeout
- Restarts the dependency
+ Fails calls immediately without trying
= The caller stays responsive and the dependency gets room to recover.
:::
