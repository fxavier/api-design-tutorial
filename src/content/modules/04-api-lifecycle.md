---
title: The life of an API
part: 1
slides: 6
minutes: 10
summary: Design, development, deployment, maintenance, retirement. Most of the cost sits in the last two.
---
## Five stages

:::flow
Design | Contract agreed and mocked
Development | Built and contract-tested
Deployment and monitoring | Released gradually, measured
Maintenance | Compatible changes only
Deprecation and retirement | Announced, measured, removed
:::

A typical API spends weeks in the first two stages and years in the fourth. So the design question is not "is this easy to build?" but "can I live with this for five years?"

## Each stage needs an exit rule

| Stage | You may move on when |
|---|---|
| Design | A consumer has built something against the mock |
| Development | Contract tests pass and every endpoint has an owner |
| Deployment | Dashboards and alerts exist, and rollback has been tried |
| Maintenance | A breaking-change check runs on every pull request |
| Retirement | Traffic is zero, or the remaining callers have been contacted |

## Retiring something in public

Two response headers announce the end in a way programs can read. [RFC 9745](https://www.rfc-editor.org/rfc/rfc9745) defines `Deprecation`, the moment from which use is discouraged. [RFC 8594](https://www.rfc-editor.org/rfc/rfc8594) defines `Sunset`, the moment it may stop working.

```http A deprecated endpoint still answers
HTTP/1.1 200 OK
Content-Type: application/json
Deprecation: @1767225600
Sunset: Tue, 30 Jun 2026 23:59:59 GMT
Link: <https://docs.baobab.example/migrate-v2>; rel="deprecation"; type="text/html"
```

`Deprecation` is a structured date (`@` and Unix seconds), while `Sunset` uses the older HTTP date format. They look inconsistent because they are, and that is a fair lesson in what happens when standards arrive six years apart.

:::seq Retiring v1 without surprises
Baobab > Partners: Email and changelog, six months ahead
Partner app > API: `GET /v1/products`
Partner app < API: `200` with `Deprecation` and `Sunset`
API > Dashboard: Count v1 calls per client id
Baobab > Partners: Contact the two still calling
Baobab > API: Short planned outages of v1
Partner app > API: `GET /v1/products`
Partner app < API: `410 Gone` with a link to the guide
:::

:::note tip Brownouts find the people email cannot
A few announced ten-minute outages of the old version, weeks before the end, reach the teams that never read the changelog, while there is still time to help them.
:::

:::interview How do you know it is safe to switch off an old version?
Measure usage per client, not in total. Ten calls a day may be one partner's nightly settlement job. You need an identifier on every call (client id or API key), a list of remaining callers, evidence that each was contacted, and a rollback plan for the first days. Contractual notice periods win over all of this.
:::

## Practice

:::exercise order Retire the old search endpoint
`GET /v1/search` is being replaced. Order the steps so no partner is surprised.
--step Release the replacement and a migration guide
--step Send `Deprecation` and `Sunset` headers on the old endpoint
--step Watch the usage of the old endpoint per client
--step Contact the clients that are still calling
--step Run short announced outages
--step Answer `410 Gone` with a link to the guide
--why Never announce the end before the replacement exists: you would be asking people to move to nowhere.
:::

## Check yourself

:::quiz
? What does `Sunset` tell a client?
- When the endpoint was created
- That the response is cached
+ When the endpoint may stop responding
- That the server is in another time zone
= `Deprecation` says "stop adopting this", `Sunset` says "it may be gone after this date".
? v1 traffic is down to 0.1%. Can you switch it off?
- Yes, that is a rounding error
+ Only after finding out who is behind it
- Never, versions are permanent
- Yes, if it is a weekend
= A tiny share can be one critical job of one important customer.
? Which stage usually costs the most over the life of an API?
- Design
- Development
- Deployment
+ Maintenance
= Years of support outweigh weeks of building, which is why early design effort pays back.
:::
