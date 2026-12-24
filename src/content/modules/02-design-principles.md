---
title: Four design principles
part: 1
slides: 2
minutes: 12
summary: Consistency, simplicity, security and performance. They sound obvious until two of them pull in opposite directions.
---
## Consistency

A consistent API lets people guess. After using `/products`, a developer should predict `/orders` without opening the docs. Decide these once and write them in a style guide:

- One case for JSON fields (`camelCase` at Baobab) and one for paths (`kebab-case`).
- One format for dates: [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339) in UTC, such as `2026-12-01T09:12:00Z`.
- One way to page, one way to sort, one error format.
- One unit for money: integer minor units plus a currency, never floating point.

```json Inconsistent
{ "ProductID": 7, "created": "01/12/26", "price": 34.9, "isActive": "Y" }
```
```json + Consistent
{ "id": "prd_7", "createdAt": "2026-12-01T09:12:00Z", "price": { "amountCents": 3490, "currency": "EUR" }, "active": true }
```

## Simplicity

Design for the common case first. If nine out of ten callers want a paid order, `POST /orders` with items and an address should be enough. Leave the rare options out until someone needs them, because you can add a field later but you cannot take one back.

:::note slide "The best API is one developers can use without reading documentation"
A useful ideal, not a licence to skip documentation. Names cannot convey rate limits, idempotency rules, error meanings or units. Aim for an API people can **start** using by guessing, with a reference that answers the rest.
:::

## Security

Every endpoint answers four questions, in this order: who is calling ([[authentication]]), may they do this to **this** object ([[authorization]]), is the input valid, and are they calling too often ([[rate limiting]]). Parts 5 to 7 take each in turn. The principle to adopt today is **deny by default**: a new endpoint is closed until someone opens it.

## Performance

Latency over a mobile network is mostly round trips, not server time. Four tools do most of the work: caching, pagination, smaller payloads and fewer trips.

## When principles collide

| Tension | Example | Baobab's decision |
|---|---|---|
| Simplicity against performance | One call for the product page, or one per resource? | Keep resources separate, add a GraphQL endpoint for the apps |
| Security against simplicity | Tell the user why login failed? | One message for wrong email and wrong password |
| Consistency against correctness | An early endpoint used `created_at` | Leave it until the next major version |
| Performance against security | Cache order details at the CDN? | No, personal data is `private, no-store` |

:::interview Two principles conflict in your design. How do you decide?
Name the consumer and the cost of being wrong. Security wins when personal data or money is exposed. Otherwise prefer the option you can reverse: a field left out can be added, a public field cannot be withdrawn. Record the decision and its reason in a short [[ADR]].
:::

## Practice

:::exercise write Clean up an inconsistent response
A new endpoint returns this order. Rewrite it in Baobab's style: `camelCase`, an opaque id starting with `ord_`, an RFC 3339 UTC timestamp in `createdAt`, and the total as `totalCents` in whole cents.
--start json
{
  "Order_ID": 1001,
  "date_created": "01/12/2026 09:12",
  "total": 93.90,
  "IsPaid": "yes"
}
--check The id is a string such as `ord_1001` :: /"id"\s*:\s*"ord_1001"/
--check `createdAt` is RFC 3339 in UTC :: /"createdAt"\s*:\s*"2026-12-01T09:12(:00(\.0+)?)?Z"/
--check The total is 9390 whole cents :: /"totalCents"\s*:\s*9390\b/
--check Paid is a real boolean :: /"(paid|isPaid)"\s*:\s*true/
--forbid No snake_case or PascalCase fields remain :: /"([A-Z]\w*|\w+_\w+)"\s*:/
--hint 01/12/2026 is ambiguous: here it means 1 December. That ambiguity is the reason RFC 3339 exists.
--solution
{
  "id": "ord_1001",
  "createdAt": "2026-12-01T09:12:00Z",
  "totalCents": 9390,
  "paid": true
}
--why Every value can now be read by a program without guessing a locale, a unit or what "yes" means.
:::

## Check yourself

:::quiz
? Why does Baobab send money as `3490` instead of `34.90`?
- Integers are encrypted more easily
+ Binary floating point cannot represent most decimal amounts exactly
- JSON has no decimal numbers
- It makes the payload smaller
= `0.1 + 0.2` is not `0.3` in IEEE 754 arithmetic. Whole cents avoid rounding surprises in every client language.
? A login fails because the email does not exist. What should the API say?
- "Unknown email"
- "Email not found, please register"
- Nothing at all
+ "Email or password is incorrect"
= A distinct message lets attackers discover which emails have accounts.
? You are unsure whether clients need an internal `supplierId`. What do you do?
+ Leave it out until someone needs it
- Include it, marked as deprecated
- Include it under a random name
- Include it only on weekdays
= Adding later is compatible. Removing later is a breaking change.
:::
