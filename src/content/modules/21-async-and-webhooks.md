---
title: Long-running work and webhooks
part: 4
minutes: 13
summary: When the answer takes minutes, stop holding the connection. Accept the work, offer a status, and call back when it is done.
---
## 202 and a status resource

A yearly sales export takes four minutes. Load balancers often cut idle connections at around 60 seconds, so waiting is not an option.

:::seq Start, check, collect
Partner > API: `POST /v1/exports`
Partner < API: `202 Accepted`, `Location: /v1/exports/exp_9`
API > Worker: Queue the job
Partner > API: `GET /v1/exports/exp_9`
Partner < API: `200` `{"status":"running"}`, `Retry-After: 20`
Worker > API: Finished, file stored
Partner > API: `GET /v1/exports/exp_9`
Partner < API: `200` `{"status":"succeeded","resultUrl":"..."}`
:::

The job is a resource with a small set of states: `queued`, `running`, `succeeded`, `failed`, `cancelled`. A failed **job** is still a successful **lookup**, so `GET` returns `200` with `"status": "failed"` and a problem object inside.

## Webhooks: let them know

Polling is simple but wasteful. A [[webhook]] reverses the direction: you send a `POST` to a URL the partner registered.

```http What Baobab sends
POST /hooks/baobab HTTP/1.1
Host: partner.example
Content-Type: application/json
Webhook-Id: evt_71
Webhook-Timestamp: 1798135200
Webhook-Signature: v1,5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd

{ "type": "order.shipped", "data": { "orderId": "ord_1001" } }
```

The header names follow [Standard Webhooks](https://www.standardwebhooks.com/), a community specification. For a full HTTP-level standard, see HTTP Message Signatures ([RFC 9421](https://www.rfc-editor.org/rfc/rfc9421)).

## Receiving one safely

```ts Verify, store, answer, then work
app.post('/hooks/baobab', express.raw({ type: 'application/json' }), async (req, res) => {
  const id = req.get('Webhook-Id'), ts = req.get('Webhook-Timestamp'), sig = req.get('Webhook-Signature')
  if (!id || !ts || !sig) return res.sendStatus(400)

  // 1. Too old: could be a replay.
  if (!(Math.abs(Date.now() / 1000 - Number(ts)) <= 300)) return res.sendStatus(400)

  // 2. Sign the raw bytes, never re-serialised JSON.
  const expected = createHmac('sha256', SECRET).update(`${id}.${ts}.`).update(req.body).digest()
  const given = Buffer.from(sig.replace(/^v1,/, ''), 'hex')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return res.sendStatus(401)

  // 3. Store once, answer fast, process later.
  await inbox.insertIfAbsent(id, req.body)
  res.sendStatus(204)
})
```

This sample encodes the signature as hex to keep it readable. Standard Webhooks uses base64, so follow your provider's documentation for the exact format.

## Sending them reliably

- Retry with [[exponential backoff]] for a day or more, then put the event where the partner can see and resend it.
- Never promise order. Include a sequence or timestamp, and let receivers fetch the current state.
- Treat the URL as hostile input. Without checks, a customer can register `http://169.254.169.254/` and make your server call your own cloud metadata service. This is [[SSRF]]: resolve the name, refuse private addresses, do not follow redirects, and send from an isolated network.
- Rotate secrets by signing with both the old and the new one for a while.

:::note tip Thin or fat events?
Fat events carry the full order: convenient, but possibly stale and full of personal data. Thin events carry an id and make the receiver fetch. For Baobab: a thin event plus `GET /v1/orders/{id}`, which also applies the partner's current permissions.
:::

:::interview How do you guarantee a partner gets every event?
Combine push and pull. Webhooks with retries give speed. An events endpoint, `GET /v1/events?after=evt_71`, lets the partner catch up after any outage, and a daily reconciliation finds what both missed. On your side, an outbox ensures that an event exists whenever the change exists. On theirs, deduplication by event id. No single mechanism is enough, and saying so is the answer.
:::

## Practice

:::exercise order Handle an incoming webhook
Put the receiver's steps in a safe order.
--step Read the raw body and the three webhook headers
--step Reject it if the timestamp is more than five minutes old
--step Compute the HMAC over id, timestamp and raw body, and compare in constant time
--step Save the event, ignoring it if the id is already stored
--step Answer 204
--step Process the event in the background
--why Verify before you trust, store before you answer, and answer before the slow work, or the sender will time out and retry.
:::

:::exercise write Accept a long job
Write the response to `POST /v1/exports` when export `exp_9` has been queued. Tell the client where to look and to wait 20 seconds.
--start http
HTTP/1.1 200 OK

--check The status is 202 :: /^HTTP\/1\.1 202\b/m
--check `Location` points to the export :: /^Location:\s*\S*\/v1\/exports\/exp_9\s*$/mi
--check `Retry-After` is 20 :: /^Retry-After:\s*20\s*$/mi
--check The body says it is queued :: /"status"\s*:\s*"queued"/
--check The body includes the id :: /"id"\s*:\s*"exp_9"/
--hint 201 would be defensible as well, since the job resource exists. 202 tells the client the work is not finished.
--solution
HTTP/1.1 202 Accepted
Location: /v1/exports/exp_9
Retry-After: 20
Content-Type: application/json

{ "id": "exp_9", "status": "queued" }
--why The client can close the connection, and even restart, without losing track of the job.
:::

## Check yourself

:::quiz
? The export failed. What does `GET /v1/exports/exp_9` return?
- 500
- 404
+ 200, with `"status": "failed"`
- 202 for ever
= The lookup worked. The job's outcome is data.
? Why compute the signature over the raw body?
- JSON cannot be hashed
+ Parsing and re-serialising can change bytes and break the signature
- It is required by TLS
- It makes the hash shorter
= Key order, spaces and number formats may differ after a round trip through a parser.
? A customer registers the webhook URL `http://10.0.0.5/admin`. What is the risk?
- The webhook will be slow
- The JSON may be invalid
- Events may arrive twice
+ Your server is made to call your internal network
= That is SSRF. Refuse private and link-local addresses, and check again after DNS resolution.
:::
