---
title: Capstone, review a refunds API
part: 8
minutes: 25
summary: A colleague hands you a design for refunds. It works in the demo. Use everything from this course to find what would go wrong in production.
---
## The brief

Support staff refund orders, fully or in part. Refunds go to an external payment provider, which takes from two seconds to one day. Partners want to know when a refund completes. Volume: 2,000 a day, 200 in the busiest hour. Money is involved, so auditors will look.

## The proposed design

```http What your colleague wrote
GET /api/refundOrder?orderId=1001&amount=34.90&token=eyJhbGciOi... HTTP/1.1
Host: api.baobab.example

HTTP/1.1 200 OK
Content-Type: application/json
Access-Control-Allow-Origin: *

{ "success": true, "card": "4111 1111 1111 1111", "newBalance": 59.0 }
```
```java + And the code behind it
@GetMapping("/api/refundOrder")
Map<String, Object> refund(@RequestParam String orderId, @RequestParam double amount) {
    var order = jdbc.queryForMap("SELECT * FROM orders WHERE id = " + orderId);
    provider.refund((String) order.get("card"), amount);
    jdbc.update("UPDATE orders SET refunded = " + amount + " WHERE id = " + orderId);
    return Map.of("success", true, "card", order.get("card"), "newBalance", balance(orderId));
}
```

Take five minutes and list the problems before you read on. There are more than ten.

:::exercise classify Name what is wrong
Match each symptom from the design with the area that covers it.
--item A link preview or crawler could trigger a refund => HTTP semantics :: `GET` must be safe. This changes state.
--item The token appears in access logs => Authentication :: Credentials belong in the `Authorization` header.
--item Any signed-in customer can refund any order => Authorization :: There is no check of role, region, ownership or amount.
--item `orderId=1 OR 1=1` reaches the database => Injection :: Concatenated SQL.
--item A timeout and a second click refund twice => Reliability :: No idempotency key and no limit on the total refunded.
--item The service crashes after calling the provider, so nothing is recorded => Reliability :: Save the intention first, then call out.
--item The full card number is returned => Data exposure :: It should not even be stored. Keep the provider's token.
--item `34.90` is a `double` => Data modelling :: Money needs whole cents.
--why Most of these are invisible in a demo. A design review exists to ask what happens on the bad day.
:::

## A better contract

:::seq Refunds, redesigned
Support app > API: `POST /v1/orders/ord_1001/refunds` with a key
API > Database: Refund `pending` and outbox event, one transaction
Support app < API: `202`, `Location: /v1/refunds/ref_1`
Worker > Payment provider: Refund, using `ref_1` as idempotency key
Payment provider > API: Webhook: completed
API > Database: Status `succeeded`, new event
API > Partner: Signed webhook `refund.succeeded`
:::

| Concern | Decision | Module |
|---|---|---|
| Resource | A refund is a thing with an id and a state | [REST resources](#/m/rest-resources) |
| Repeats | `Idempotency-Key`, unique constraint | [Idempotency](#/m/idempotency-and-concurrency) |
| Two people at once | Lock the order row while checking the amount left | [Idempotency](#/m/idempotency-and-concurrency) |
| Slow provider | `202`, status resource, webhook | [Long-running work](#/m/async-and-webhooks) |
| Who may refund | Permission, same region, MFA above €200 | [Access models](#/m/access-models) |
| Errors | `409` when more than the remaining amount | [Errors](#/m/errors-and-validation) |
| Abuse | Per-user limit, alert on unusual totals | [Rate limiting](#/m/rate-limiting) |
| Proof | Append-only audit log: who, what, when, why | [Observability](#/m/gateways-and-observability) |

## Write the request

:::exercise write Request a partial refund
Write the request for refunding €12.50 of order `ord_1001` because the item arrived damaged. Use a bearer token, an idempotency key, and the fields `amountCents` and `reason` (value `damaged`).
--start http
GET /api/refundOrder?orderId=1001&amount=12.50 HTTP/1.1
Host: api.baobab.example
--check Creates a refund under the order :: /^POST \/v1\/orders\/ord_1001\/refunds HTTP\/1\.1/m
--check Sends a bearer token :: /^Authorization:\s*Bearer \S+/mi
--check Has an idempotency key :: /^Idempotency-Key:\s*\S{8,}/mi
--check Declares JSON :: /^Content-Type:\s*application\/json/mi
--check The amount is in whole cents :: /"amountCents"\s*:\s*1250\b/
--check The reason is `damaged` :: /"reason"\s*:\s*"damaged"/
--forbid No card data :: /card|4111/i
--solution
POST /v1/orders/ord_1001/refunds HTTP/1.1
Host: api.baobab.example
Authorization: Bearer eyJhbGciOi...
Idempotency-Key: 5f0c6a52-2a5e-4a3e-9d0e-0b9f3a1c7e11
Content-Type: application/json

{ "amountCents": 1250, "reason": "damaged" }
--why The server finds the order, the payment and the remaining amount itself. The client states only its intention.
:::

:::exercise write Protect the total
Two agents refund the same order at the same moment. Write the SQL transaction that makes it impossible to refund more than was paid. Tables: `orders (id, total_cents)` and `refunds (id, order_id, amount_cents, status)`. Parameters: `$1` order, `$2` refund id, `$3` amount.
--start sql
SELECT total_cents FROM orders WHERE id = $1;
INSERT INTO refunds (id, order_id, amount_cents, status) VALUES ($2, $1, $3, 'pending');
--check Runs in a transaction :: /\bBEGIN\b[\s\S]*\bCOMMIT\b/i
--check Locks the order row first :: /FROM\s+orders[\s\S]*?WHERE\s+id\s*=\s*\$1[\s\S]*?FOR\s+(NO\s+KEY\s+)?UPDATE/i
--check Adds up existing refunds :: /SUM\s*\(\s*(\w+\.)?amount_cents\s*\)/i
--check Handles an order without refunds :: /COALESCE\s*\(/i
--check Ignores failed refunds :: /status\s*(<>|!=)\s*'failed'|status\s+IN\s*\(\s*'(pending|succeeded)'\s*,\s*'(pending|succeeded)'\s*\)/i
--check Inserts only if enough is left :: /INSERT\s+INTO\s+refunds[\s\S]*SELECT[\s\S]*WHERE[\s\S]*(<=|>=)/i
--hint `INSERT ... SELECT ... WHERE` inserts nothing when the condition is false. Zero rows means 409.
--solution
BEGIN;
SELECT total_cents FROM orders WHERE id = $1 FOR UPDATE;

INSERT INTO refunds (id, order_id, amount_cents, status)
SELECT $2, o.id, $3, 'pending'
FROM orders o
WHERE o.id = $1
  AND $3 + (
    SELECT COALESCE(SUM(r.amount_cents), 0)
    FROM refunds r
    WHERE r.order_id = o.id AND r.status <> 'failed'
  ) <= o.total_cents;
COMMIT;
--why The row lock makes the second agent wait, and then its sum includes the first refund. Pending refunds count too, because their money is already promised.
:::

## The review checklist

Keep this for your next design review:

1. Who uses it, and could they start in ten minutes?
2. What happens when each request is sent twice?
3. What happens when each dependency takes 30 seconds?
4. What can a signed-in attacker do by changing ids?
5. Which fields could we never remove again?
6. How do lists behave with a million rows?
7. How would we notice that it is broken, and who gets called?
8. How do we switch it off one day?

:::interview Present this redesign in two minutes.
Start with the risk: the old design could pay twice, pay anyone, and leave no trace. Then the idea in one sentence: a refund becomes a resource with a state, created idempotently and completed asynchronously. Name the two hardest decisions, which are the row lock (simple and correct at 200 an hour, revisit at 200 a second) and `202` instead of waiting (the provider can take a day). End with how you will know it works: a daily reconciliation against the provider's report, which must differ by zero.
:::

## Check yourself

:::quiz
? The provider call times out. In what state should the refund be?
- `failed`, so staff can try again
- `succeeded`, to be optimistic
+ Still `pending`, until the provider's answer is known
- Deleted
= The money may have moved. Ask the provider again with the same key, or wait for the webhook.
? Why save the refund before calling the provider?
+ If the process dies, there is a record to continue from
- Databases are faster than APIs
- The provider requires it
- To avoid using a queue
= Calling first can move money that your system knows nothing about.
? Why does `POST /v1/orders/{id}/refunds` not accept a card number?
- Card numbers are too long for JSON
- HTTPS cannot protect them
- Only GET can carry them
+ The server already knows where the money came from
= Accepting it would allow refunds to any card, and bring your API into the scope of card security rules.
:::
