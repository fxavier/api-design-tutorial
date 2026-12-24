---
title: HTTP semantics
part: 2
slides: 10
minutes: 15
summary: Methods, status codes and headers are a shared vocabulary. Proxies, caches and client libraries act on it, so using it correctly gives you features for free.
---
## Anatomy

```http Request
GET /v1/products/prd_1 HTTP/1.1
Host: api.baobab.example
Accept: application/json
Authorization: Bearer eyJhbGciOi...
```
```http + Response
HTTP/1.1 200 OK
Content-Type: application/json
Cache-Control: public, max-age=60
ETag: "prd_1-v1"

{ "id": "prd_1", "name": "Copper kettle", "priceCents": 3490 }
```

## Methods are promises

[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110) gives each method properties, and other software relies on them. **Safe** means the client asks for no change. **Idempotent** means that repeating it has the same effect as doing it once.

| Method | Use | Safe | Idempotent |
|---|---|---|---|
| `GET` | Read | Yes | Yes |
| `HEAD` | Read the headers only | Yes | Yes |
| `QUERY` | Read, with the question in the body | Yes | Yes |
| `PUT` | Create or replace at a known URL | No | Yes |
| `DELETE` | Remove | No | Yes |
| `POST` | Create, or process something | No | No |
| `PATCH` | Change part of it | No | Not guaranteed |

:::note slide "PUT: update data, POST: create data"
Close, but it causes bugs. `PUT` **replaces** the whole representation: send it without `stock` and you have asked to remove `stock`. Use `PATCH` for partial updates. And `POST` means "process this", which includes creating but also cancelling, searching or calculating.
:::

`QUERY` is the newcomer: [RFC 10008](https://www.rfc-editor.org/rfc/rfc10008) was published in June 2026. It suits searches too large for a URL that should still be retryable and cacheable. Check that your framework, gateway and CDN accept it, and keep a `POST /searches` fallback until they do.

## Status codes a client can act on

| Code | Meaning | What a client should do |
|---|---|---|
| `200` `201` `204` | Worked, created, worked with no body | Continue |
| `202` | Accepted, not finished | Check back later |
| `304` | Your copy is still good | Use the cache |
| `400` | Malformed request | Fix the code, do not retry |
| `401` | Not authenticated | Get a token |
| `403` | Authenticated, not allowed | Stop |
| `404` | No such resource, or not for you | Stop |
| `409` | Conflicts with current state | Refresh, then decide |
| `422` | Well-formed but invalid | Show the field errors |
| `429` | Too many requests | Wait for `Retry-After` |
| `500` | Our fault | Retry if idempotent, with backoff |
| `503` | Temporarily unavailable | Wait, then retry |

:::note warn Never return 200 with an error inside
Monitoring, retries and caches read the status, not your JSON. `200 {"success": false}` hides failures from all three.
:::

## Headers that do work

- `Content-Type` says what the body is. `Accept` says what the client can read.
- `Cache-Control` and `ETag` drive [caching](#/m/caching).
- `Authorization` carries credentials. Never put them in the URL, where logs will keep them.
- `Location` points to what a `201` created.
- `Retry-After` turns a `429` or `503` into a plan.

:::widget rest errors
:::

:::interview 401 or 403? 400 or 422? 404 or 403?
401: I do not know who you are, and the response must include `WWW-Authenticate`. 403: I know you, and no. 400: I cannot parse this. 422: I parsed it and a rule fails; many good APIs use 400 for both, so what matters is choosing one and documenting it. 404 instead of 403 when admitting that the object exists would leak information, such as someone else's order id.
:::

## Practice

:::exercise classify Choose the status code
What should Baobab's API answer?
--item The JSON body ends in the middle of a string => 400 :: The body cannot be parsed, so no rule can even be checked.
--item The token expired a minute ago => 401 :: The caller must authenticate again.
--item A customer calls the admin-only price endpoint => 403 :: We know who it is, and a new token will not help.
--item Cancel an order that already shipped => 409 :: Valid request, incompatible with the current state.
--item `quantity` is -2 => 422 :: Well-formed JSON that breaks a rule.
--item Order 21 in a window that allows 20 requests => 429 :: Include `Retry-After`.
--why Each code implies a different next step for the client. That is the test for choosing one.
:::

:::exercise write Write a partial update by hand
Write the raw HTTP request that changes only the price of `prd_1` to 2990 cents. The API lives at `api.baobab.example`, expects a JSON merge patch ([RFC 7396](https://www.rfc-editor.org/rfc/rfc7396)) and needs a bearer token.
--start http
PUT /v1/products/prd_1/updatePrice?token=abc HTTP/1.1
--check Uses `PATCH` on the product itself :: /^PATCH \/v1\/products\/prd_1 HTTP\/1\.1/m
--check Has the `Host` header :: /^Host:\s*api\.baobab\.example/mi
--check Sends the token in `Authorization` :: /^Authorization:\s*Bearer \S+/mi
--check Declares `application/merge-patch+json` :: /^Content-Type:\s*application\/merge-patch\+json/mi
--check The body changes only the price :: /\n\s*\n\s*\{\s*"priceCents"\s*:\s*2990\s*\}\s*$/
--forbid No token in the URL :: /\?\S*token=/i
--hint A blank line separates headers from the body.
--solution
PATCH /v1/products/prd_1 HTTP/1.1
Host: api.baobab.example
Authorization: Bearer eyJhbGciOi...
Content-Type: application/merge-patch+json

{ "priceCents": 2990 }
--why The URL names the thing, the method names the change, and the media type says how to read the body. In production you would add `If-Match` too.
:::

## Check yourself

:::quiz
? A proxy loses the connection during a request and retries it automatically. For which one is that dangerous?
- `GET /products`
- `PUT /products/prd_1`
- `DELETE /products/prd_1`
+ `POST /orders`
= POST is neither safe nor idempotent, so a blind retry can create a second order.
? A client sends `PUT /products/prd_1` with only `{"priceCents": 2990}`. What has it asked for?
- To change only the price
+ To replace the product with one that has only a price
- To create a price resource
- Nothing, because PUT has no body
= PUT carries the complete new representation. Use PATCH for a partial change.
? DELETE is called twice: the first returns 204, the second 404. Is it still idempotent?
+ Yes, the state on the server is the same after both
- No, the responses differ
- Only if both return 204
- Only over HTTP/2
= Idempotency is about the effect on the server, not about identical responses.
:::
