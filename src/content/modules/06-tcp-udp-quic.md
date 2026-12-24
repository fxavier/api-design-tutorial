---
title: TCP, UDP and QUIC
part: 2
slides: 16, 17, 18, 19
minutes: 13
summary: Reliability costs round trips and waiting. See where the time goes, and why HTTP/3 moved to UDP.
---
## Two contracts for moving bytes

| | TCP | UDP |
|---|---|---|
| Before sending | Three-way handshake | Nothing |
| Lost packets | Sent again | Gone |
| Order | Guaranteed | Not guaranteed |
| Flow and congestion control | Yes | None, it is up to you |
| Typical use | HTTP/1.1, HTTP/2, databases | DNS, voice, games, and QUIC |

:::seq Opening a TCP connection
Client > Server: `SYN`
Client < Server: `SYN-ACK`
Client > Server: `ACK`
Client > Server: First bytes of the request
Server > Client: `ACK` and response
:::

One round trip passes before any data moves, and TLS 1.3 adds another. From Maputo to a server in Dublin, at roughly 200 ms per round trip, that is about 400 ms before the first byte of your request leaves. This is why connection reuse matters more than shaving 5 ms off your handler.

:::note slide "Guaranteed delivery"
TCP guarantees that bytes arrive in order **or that you learn the connection broke**. It does not guarantee that the other application processed them. If the connection drops after you send an order, you cannot know whether it was placed. That gap is the reason [idempotency keys](#/m/idempotency-and-concurrency) exist.
:::

## Head-of-line blocking

TCP delivers in order, so one lost packet holds back everything behind it, even bytes that belong to another response. HTTP/2 multiplexes many responses over one TCP connection, which makes this worse on lossy networks.

[[QUIC]] ([RFC 9000](https://www.rfc-editor.org/rfc/rfc9000)) runs over UDP and does its own retransmission per stream. A loss in response A no longer delays response B. HTTP/3 ([RFC 9114](https://www.rfc-editor.org/rfc/rfc9114)) is HTTP over QUIC. Compare the three:

:::widget transport
:::

Try this: set TCP, note "arrived but held back", then switch to QUIC with the same losses.

:::note slide "UDP is fast"
UDP is not faster on the wire. It skips the waiting: no handshake, no retransmission, no ordering. If your application needs those, you will rebuild them, as QUIC did. Choose raw UDP only when a late packet is worthless, as in live voice.
:::

## What to do about it as an API designer

- Reuse connections: pool them on servers, keep-alive on clients.
- Terminate TLS near users with a CDN, and keep warm connections from there to your origin.
- Offer HTTP/3 at the edge. Your origin code does not change.
- Combine chatty calls. Six sequential calls over a 200 ms link cost 1.2 s whatever the server does.

:::interview Why did HTTP/3 move to UDP? Is it not unreliable?
UDP is only the carrier. QUIC adds reliability, ordering, congestion control and TLS 1.3 above it. Building on UDP avoided changing operating system kernels and middleboxes, which ignore or drop unknown transport protocols. The gains are independent streams, a combined transport and TLS handshake, and connections that survive a change of network because they use a connection id rather than an address.
:::

## Practice

:::exercise classify Pick the transport
Choose what Baobab should use for each feature.
--item Place an order from the mobile app => HTTP over TCP or QUIC :: Losing part of an order is unacceptable, and HTTP already gives you this.
--item Live voice with customer support => UDP :: A packet that arrives late is useless, so do not wait for it. In browsers, WebRTC does this for you.
--item Look up `api.baobab.example` in DNS => UDP :: One small question and one small answer. DNS falls back to TCP for large ones.
--item Query PostgreSQL from the order service => TCP :: The PostgreSQL protocol runs over a TCP connection, which is why pooling matters.
--why Ask what a late packet is worth. If the answer is "nothing", UDP. Otherwise let TCP or QUIC do the work.
:::

## Check yourself

:::quiz
? A client sends an order over TCP and the connection drops before the response. What does it know?
- The order was placed
- The order was not placed
+ Neither, it could be either
- TCP will place it later
= The request may have been processed before the break. Only the application can settle this, with an idempotency key.
? With HTTP/2 over TCP, one packet of response A is lost. What happens to response B?
+ It waits, although its bytes have arrived
- It is delivered at once
- It is discarded
- It switches to UDP
= TCP does not know about HTTP streams. It holds everything until the gap is filled.
? The API server answers in 5 ms, but users 200 ms away see 600 ms on the first call. What helps most?
- A faster JSON library
- More CPU
- Shorter field names
+ Terminating connections at an edge near the users
= Almost all the time is handshake round trips, so bring the handshake closer.
:::
