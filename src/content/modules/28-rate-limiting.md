---
title: Rate limiting
part: 7
slides: 40, 41
minutes: 13
summary: Limits protect the service from abuse, accidents and its most enthusiastic customer. Choose what to count, how to count it, and what to tell the caller.
---
## What to count by

| Key | Protects against | Weak spot |
|---|---|---|
| Per endpoint | Expensive operations: search, exports, login | Says nothing about who |
| Per user or API key | One client using everyone's share | Needs authentication first |
| Per IP address | Anonymous abuse | Offices and mobile networks share one address |
| Overall | Overload of the whole service | Punishes everybody |

Combine them. Baobab allows 100 requests per minute per user, 5 login attempts per minute per account **and** per network, and one export at a time per partner.

:::note slide "Overall to mitigate DDoS"
An application limiter helps with bursts and scripts. A volumetric [[DDoS]] fills your network link before your code runs, so it has to be absorbed at the edge by a CDN or a scrubbing service.
:::

## Four algorithms

:::widget limiter
:::

Look at "Around a window edge" with the fixed window: 20 requests pass within moments, against a limit of 10. **Recommendation:** token bucket for public APIs, since real clients send short bursts, and sliding counter when you must promise a strict number.

## One counter, many servers

With ten instances and local counters, a limit of 100 becomes 1,000. Keep the state in Redis, and make read and update a single atomic step, or two instances will both see "99".

```text token_bucket.lua (runs atomically inside Redis)
-- KEYS[1] bucket, ARGV: capacity, refill per second, now (seconds, fractional)
local b = redis.call('HMGET', KEYS[1], 'tokens', 'at')
local capacity, rate, now = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local tokens = tonumber(b[1]) or capacity
local at = tonumber(b[2]) or now
tokens = math.min(capacity, tokens + math.max(0, now - at) * rate)
local allowed = tokens >= 1
if allowed then tokens = tokens - 1 end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'at', now)
redis.call('EXPIRE', KEYS[1], math.ceil(capacity / rate) * 2)
return { allowed and 1 or 0, tostring(tokens) }
```
```java + Calling it (Spring Data Redis)
boolean allow(String userId) {
    try {
        List<?> r = redis.execute(tokenBucket, List.of("rl:" + userId),
            "20", "1.67", String.valueOf(clock.millis() / 1000.0));
        return Long.valueOf(1).equals(r.get(0));
    } catch (RedisConnectionFailureException e) {
        log.warn("Rate limiter unavailable, allowing the request", e);
        return true; // fail open for reads. For login, fail closed or use a local limit.
    }
}
```

## Tell the client

```http A helpful refusal
HTTP/1.1 429 Too Many Requests
Content-Type: application/problem+json
Retry-After: 12
RateLimit-Policy: "default";q=100;w=60
RateLimit: "default";r=0;t=12

{ "type": "https://api.baobab.example/problems/rate-limited", "title": "Too many requests", "status": 429 }
```

`429` comes from [RFC 6585](https://www.rfc-editor.org/rfc/rfc6585). The `RateLimit` fields are an [IETF draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/) (December 2026), and many APIs still use `X-RateLimit-*`. `Retry-After` is the one every client understands. Send the fields on successful responses as well, so clients slow down before they hit the wall.

:::note tip Limit cost, not only count
One search over the full catalogue may cost as much as a hundred lookups. Charge operations different numbers of tokens, just as GraphQL cost limits do.
:::

:::interview Design a rate limiter for 50,000 requests per second.
Clarify the goal: fairness or protection. Put it at the gateway with a token bucket per client in Redis, updated atomically by a script and sharded by client id. One round trip costs about a millisecond. To reduce that, let each node take small batches of tokens locally and accept a slight overshoot. Decide the failure mode: open for reads, closed for login. Return `429` with `Retry-After`, expose the counters as metrics, and run new limits in log-only mode first to see whom they would have hit.
:::

## Practice

:::exercise classify Choose the key and the reaction
Which limit handles each situation best?
--item A script tries 10,000 passwords against one account => Per account :: The attacker may use thousands of addresses, but the target is one account.
--item A partner's bug sends the same request in a loop => Per API key :: Others must not suffer from it.
--item Anonymous scraping of the product list => Per IP address :: There is no identity to count by. Combine it with caching and bot detection.
--item 200 Gbit/s of junk packets => Edge protection :: It never reaches your application in one piece.
--item PDF exports use all the CPU => Per endpoint :: The operation is expensive whoever asks.
--why Count by the thing that is being abused, not by whatever is easiest to read from the request.
:::

:::exercise write Refuse politely
Write the complete response for a client that used all of its 100 requests per 60 seconds and must wait 30 seconds. Policy name `"default"`, problem type `https://api.baobab.example/problems/rate-limited`.
--start http
HTTP/1.1 503 Service Unavailable

Slow down!
--check The status is 429 :: /^HTTP\/1\.1 429\b/m
--check `Retry-After` is 30 :: /^Retry-After:\s*30\s*$/mi
--check `RateLimit-Policy` states the quota and window :: /^RateLimit-Policy:\s*"default"\s*;\s*q=100\s*;\s*w=60\s*$/mi
--check `RateLimit` says nothing is left for 30 seconds :: /^RateLimit:\s*"default"\s*;\s*r=0\s*;\s*t=30\s*$/mi
--check The body is a problem document :: /^Content-Type:\s*application\/problem\+json[\s\S]*"type"\s*:\s*"https:\/\/api\.baobab\.example\/problems\/rate-limited"/mi
--hint 503 would say that the service is in trouble. Here only this client is.
--solution
HTTP/1.1 429 Too Many Requests
Content-Type: application/problem+json
Retry-After: 30
RateLimit-Policy: "default";q=100;w=60
RateLimit: "default";r=0;t=30

{
  "type": "https://api.baobab.example/problems/rate-limited",
  "title": "Too many requests",
  "status": 429,
  "detail": "You used all 100 requests for this minute. Try again in 30 seconds."
}
--why A client that knows the policy and the wait time can behave well without a support ticket.
:::

## Check yourself

:::quiz
? Fixed window, limit 10 per minute. How many requests can pass within two seconds?
- 10
+ 20
- 60
- Unlimited
= Ten at the end of one window and ten at the start of the next.
? Ten instances each keep their own counter for a limit of 100. What is the real limit?
- 10
- 100
+ Up to 1,000
- 110
= Each instance allows 100. A shared, atomic counter is needed.
? Redis is unreachable. What should the limiter on the login endpoint do?
- Allow everything until it is back
- Return 200 without checking the password
- Delete the user's session
+ Refuse, or fall back to a strict local limit
= Failing open on login invites password guessing. For ordinary reads, failing open is reasonable.
:::
