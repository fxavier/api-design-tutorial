---
title: Gateways and observability
part: 8
minutes: 14
summary: A gateway gives you one front door. Observability tells you what happens behind it, including the things you did not think to ask.
---
## What belongs in a gateway

| In the gateway | In the services |
|---|---|
| TLS, routing, HTTP versions | Business rules |
| Token validation, coarse scopes | Object-level authorization |
| Quotas per client | Limits on expensive operations |
| Request ids, access logs | Domain events and audit |
| Response caching | Data ownership |

The boundary matters. Once pricing rules live in gateway scripts, you have a monolith without tests. And treat it as critical infrastructure: at least two instances, configuration in Git, and staged rollouts, since one bad rule affects every API at once.

## Backend for frontend

A [[BFF]] is a thin backend for one client. The mobile app gets one small response per screen, the web app gets another, and tokens stay on the server.

:::seq One screen, one call
Mobile app > Mobile BFF: `GET /screens/order/ord_1001`
Mobile BFF > Orders: Order
Mobile BFF > Catalogue: Names and images, in parallel
Mobile BFF > Shipping: Location, 200 ms limit
Mobile BFF x Shipping: Too slow
Mobile app < Mobile BFF: Order without the live map
:::

## Three signals

- **Metrics** tell you that something is wrong. Track rate, errors and duration for each route. Use the route template as the label (`/v1/orders/{id}`), never the real path, or every order creates a new time series.
- **Traces** tell you where. [W3C Trace Context](https://www.w3.org/TR/trace-context/) carries an id across services in the `traceparent` header.
- **Logs** tell you why. Structured, with the trace id, and without tokens or personal data.

[OpenTelemetry](https://opentelemetry.io/docs/) covers all three with one set of libraries and a vendor-neutral protocol.

```properties Quarkus
quarkus.application.name=orders
quarkus.otel.exporter.otlp.endpoint=http://otel-collector:4317
quarkus.otel.traces.sampler=parentbased_traceidratio
quarkus.otel.traces.sampler.arg=0.1
quarkus.log.console.format=%d{HH:mm:ss} %-5p traceId=%X{traceId} [%c{2.}] %s%e%n
```

Averages hide pain. If the mean is 80 ms and the p99 is 4 s, one request in a hundred is terrible, and a page that makes 20 calls has about an 18% chance of hitting at least one of those.

## SLOs and error budgets

An [[SLO]] is a target seen from the user: "99.9% of order placements succeed in under 500 ms, over 30 days". What remains is the error budget, which you can spend on releases and experiments.

:::widget budget
:::

Alert on how fast the budget burns, not on every blip. Burning 14 times faster than planned deserves a phone call. Twice as fast deserves a ticket.

:::note case What the status codes said
Baobab's error rate was a perfect 0.0%. But the trace of one slow checkout showed four retries inside it, all of them hidden, because the last one succeeded. Retries are now a metric of their own, and that metric rose 20 minutes before the next outage.
:::

:::interview p99 latency doubled after a release. What do you do?
If users are affected and rollback is safe, roll back first and investigate afterwards. Then compare by route and by version: one route or all? Open slow traces from both versions and look for the span that grew: a new call, a sequential loop, a query without an index, a smaller connection pool. Confirm with a load test. Finally, ask why the canary stage did not catch it, and add p99 per version to its automatic checks.
:::

## Practice

:::exercise classify Which signal answers the question?
Choose where to look first.
--item Are more orders failing than yesterday? => Metrics :: Cheap numbers over time, and the basis for alerts.
--item Which of six services made this checkout slow? => Traces :: One request, broken down by span.
--item What did the payment provider answer for ord_1001? => Logs :: The detail of a single event.
--item Will we meet our 30-day target? => Metrics :: The error budget is computed from counters.
--item Did these two database calls run in parallel or one after the other? => Traces :: The timeline shows it at a glance.
--why Metrics to notice, traces to locate, logs to explain, all connected by the trace id.
:::

## Check yourself

:::quiz
? Why label metrics with `/v1/orders/{id}` instead of the real path?
- Real paths are secret
- It makes requests faster
+ Each distinct value would create a new time series
- Templates are easier to encrypt
= High cardinality makes metric systems slow and expensive.
? Your SLO is 99.9% over 30 days. How much complete downtime is that?
+ About 43 minutes
- About 4 minutes
- About 7 hours
- Zero
= 30 days have 43,200 minutes, and 0.1% of them is 43.2.
? Where should "customers may cancel only before shipping" be enforced?
- In the gateway
- In the mobile app
- In the CDN
+ In the order service
= It is a business rule that needs order data, and it must hold for every caller.
:::
