---
title: Idempotency and concurrency
part: 4
minutes: 14
summary: Networks repeat requests and people edit at the same time. Two headers stop both from corrupting data.
---
## The question a timeout leaves open

:::seq One tap, two orders
App > API: `POST /v1/orders`
API > Database: Insert ord_1004
API x App: Response lost, mobile signal dropped
App > API: Retry: `POST /v1/orders`
API > Database: Insert ord_1005
App < API: `201 Created`: the shopper pays twice
:::

The client did nothing wrong. It cannot know whether the first attempt worked, so the server must be able to recognise a repeat.

## Idempotency-Key

The client creates a unique key **per intention**, not per attempt, and sends the same key on every retry. The header is widely used, by Stripe among others, and is being standardised: [the IETF draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) is active but not yet an RFC (December 2026).

| Situation | Answer |
|---|---|
| New key | Do the work, store the response |
| Same key, same body, finished | Replay the stored response |
| Same key, still running | `409`, try again shortly |
| Same key, different body | `422`, this is a client bug |
| Key missing where required | `400` |

:::widget rest orders
:::

## Get the storage right

```sql The key and the order share one transaction
CREATE TABLE idempotency_key (
  user_id      text  NOT NULL,
  key          text  NOT NULL,
  request_hash bytea NOT NULL,
  status       int,
  response     jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

BEGIN;
INSERT INTO idempotency_key (user_id, key, request_hash)
VALUES ($1, $2, $3) ON CONFLICT DO NOTHING;   -- 0 rows: someone was here first
-- 1 row: create the order, then store the response
UPDATE idempotency_key SET status = 201, response = $4 WHERE user_id = $1 AND key = $2;
COMMIT;
```

- **Never check first and insert later.** Two retries can both see "not found". Let the unique constraint decide.
- Scope the key to the user. Otherwise one customer could replay another's response.
- With this transaction, a concurrent duplicate waits on the insert and then finds the finished row. If the work calls an external service, commit an "in progress" row first and answer `409` meanwhile.
- Expire keys after a documented time, for example 24 hours.
- Pass a key on to payment providers too, derived from your order id.

## Lost updates

Two editors open the same product. Ana changes the price, Rui changes the stock, and the last save silently erases the other. The cure is [[optimistic locking]] over HTTP:

:::seq If-Match detects the conflict
Rui > API: `GET /v1/products/prd_1`
Rui < API: `ETag: "prd_1-v1"`
Ana > API: `PATCH`, `If-Match: "prd_1-v1"`
Ana < API: `200`, `ETag: "prd_1-v2"`
Rui > API: `PATCH`, `If-Match: "prd_1-v1"`
Rui < API: `412 Precondition Failed`
:::

Rui's client fetches the new version, shows the difference and tries again. Require the header: answer `428 Precondition Required` ([RFC 6585](https://www.rfc-editor.org/rfc/rfc6585)) when it is missing. In SQL it is one condition: `UPDATE ... SET version = version + 1 WHERE id = $1 AND version = $2`. Zero rows updated means `412`.

:::note warn PUT is idempotent, but not safe to repeat blindly
Repeating your own `PUT` an hour later may undo somebody else's change made in between. Idempotent means that repeating it adds no further effect, not that nobody else was there. Combine it with `If-Match`.
:::

:::interview A customer was charged twice. Walk me through it.
Find both charges and compare their idempotency keys. Different keys for the same tap: the client generated a key per attempt, so fix the client. Same key: your deduplication has a race, probably a check followed by an insert, so replace it with a unique constraint. No key: the endpoint accepted a request without one, so make it mandatory. Then check the hop to the payment provider, which needs its own key. Refund first, analyse second.
:::

## Practice

:::exercise write Make an order retry-safe
Write the full request that places an order for 1 unit of `prd_4`, so it can be retried after a timeout. Use Ana's token, `demo-ana`.
--start http
POST /v1/orders HTTP/1.1
Host: api.baobab.example
--check It is a `POST` to `/v1/orders` :: /^POST \/v1\/orders HTTP\/1\.1/m
--check Has an `Idempotency-Key` of at least 16 characters :: /^Idempotency-Key:\s*"?[\w-]{16,}"?\s*$/mi
--check Sends the token :: /^Authorization:\s*Bearer demo-ana\s*$/mi
--check Declares JSON :: /^Content-Type:\s*application\/json/mi
--check The body orders one `prd_4` :: /"productId"\s*:\s*"prd_4"[\s\S]*"quantity"\s*:\s*1\b|"quantity"\s*:\s*1\b[\s\S]*"productId"\s*:\s*"prd_4"/
--forbid The client does not send a price :: /price|total/i
--hint A UUID is the usual choice for the key.
--solution
POST /v1/orders HTTP/1.1
Host: api.baobab.example
Authorization: Bearer demo-ana
Content-Type: application/json
Idempotency-Key: 8e03978e-40d5-43e8-bc93-6894a57f9324

{ "items": [{ "productId": "prd_4", "quantity": 1 }] }
--why The key belongs to the tap on "Buy". Every retry of that tap carries the same one. The price comes from the server, never from the client.
:::

:::exercise order Handle a retried order on the server
Put the steps of the server logic in order, for a request with an `Idempotency-Key`.
--step Authenticate the caller
--step Hash the body and insert the key, relying on the unique constraint
--step If the key already existed, compare hashes and replay the stored response
--step Otherwise create the order in the same transaction
--step Store the response with the key
--step Commit, then answer 201
--why Inserting the key before doing the work is what closes the race between two simultaneous retries.
:::

## Check yourself

:::quiz
? When should a client generate a new idempotency key?
- For every HTTP attempt
+ For every new intention of the user
- Once per session
- Once per day
= Retries of the same purchase must share a key, or the server sees different purchases.
? "SELECT the key, and if it is absent INSERT it." What can go wrong?
- Nothing
- The key may be too long
+ Two concurrent retries can both find it absent
- The database may sort it wrongly
= Check-then-act is a race. A unique constraint settles it atomically.
? Rui's `PATCH` returns 412. What does it mean?
- His token expired
- The product is out of stock
- The JSON was invalid
+ The product changed since he read it
= His `If-Match` value no longer equals the current ETag, so nothing was overwritten.
:::
