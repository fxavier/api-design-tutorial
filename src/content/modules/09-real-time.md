---
title: Real time with polling, SSE and WebSockets
part: 2
slides: 12
minutes: 13
summary: HTTP cannot let the server speak first. Four techniques work around that, and the simplest one that fits is usually right.
---
## Four techniques

| Technique | How it works | Use it for |
|---|---|---|
| Short polling | Ask every few seconds | Changes are rare and delay is fine |
| Long polling | The server holds the request until something happens | Push through very old infrastructure |
| [[SSE]] | One long HTTP response that keeps sending events | Server to client: status, notifications, feeds |
| [[WebSocket]] | An upgraded connection, both ways | Chat, collaboration, live location |

:::seq A WebSocket connection
Client > Server: `GET /live` with `Upgrade: websocket`
Client < Server: `101 Switching Protocols`
Server > Client: `{"type":"order.shipped"}`
Client > Server: `{"type":"subscribe","orderId":"ord_1001"}`
Server > Client: `{"type":"courier.moved"}`
:::

:::widget realtime
:::

## SSE is underrated

The slide compares polling with WebSockets, but most "real-time" features only push one way. For those, SSE is plain HTTP. It works with your usual authentication, logs and load balancers, and the browser reconnects by itself and says where it stopped.

```http The wire format
HTTP/1.1 200 OK
Content-Type: text/event-stream
Cache-Control: no-store

id: 41
event: order.status
data: {"orderId":"ord_1001","status":"shipped"}

id: 42
event: order.status
data: {"orderId":"ord_1001","status":"delivered"}
```
```java + Spring Boot (WebFlux)
@GetMapping(path = "/v1/orders/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
Flux<ServerSentEvent<OrderStatus>> events(@PathVariable String id,
        @RequestHeader(name = "Last-Event-ID", required = false) Long lastSeen,
        @AuthenticationPrincipal Jwt user) {
    orders.requireOwner(id, user.getSubject());
    return statuses.since(id, lastSeen)            // replay what was missed, then live
        .map(s -> ServerSentEvent.builder(s).id(s.sequence().toString()).event("order.status").build());
}
```
```ts + Browser
const events = new EventSource('/v1/orders/ord_1001/events', { withCredentials: true })
events.addEventListener('order.status', (e) => render(JSON.parse(e.data)))
// Reconnects by itself and sends Last-Event-ID: 42
```

:::note warn Limits to plan for
Over HTTP/1.1 a browser opens about six connections per host, and each `EventSource` holds one, so serve SSE over HTTP/2 or later. The browser's `EventSource` also cannot set an `Authorization` header: use a cookie, or a `fetch`-based client.
:::

## What WebSockets cost

A WebSocket leaves HTTP behind after the handshake. You now own message types, error formats, versioning, authorization per message, [[backpressure]] and heartbeats. Connections are state: a deployment disconnects everyone, and all of them reconnect at once unless you add jitter.

- Check the `Origin` header in the handshake. CORS does not apply to WebSockets.
- Fan out through a broker such as Redis or Kafka, because the event may happen on another server than the one holding the connection.
- On reconnection, let the client ask for "everything after 42". A dropped connection must not mean lost data.

:::interview Design live order tracking for 200,000 concurrent shoppers.
Updates go one way, so start with SSE over HTTP/2 through dedicated connection servers, not the order service. Order events go to a broker, and each connection server subscribes to the orders its clients watch. Every event has a sequence number, so `Last-Event-ID` can replay from a short retained log. Capacity is about memory and file descriptors per connection: at 50,000 per node, four nodes plus spare. Reconnect with jitter, and fall back to polling a cached status endpoint.
:::

## Practice

:::exercise classify Choose the simplest technique that works
What would you recommend for each Baobab feature?
--item Monthly sales report, ready some time in the next hour => Polling :: Rare and not urgent. Checking once a minute is fine.
--item Order status on the tracking page => SSE :: The server talks, the browser listens.
--item Chat with customer support => WebSocket :: Both sides send at any moment.
--item "New products" badge refreshed every five minutes => Polling :: A cached GET is almost free.
--item Live auction price shown to spectators => SSE :: One-way feed. Bids can be ordinary POST requests.
--item Two people editing the same wish list => WebSocket :: Frequent small messages in both directions.
--why Start from the direction of the data. One-way push rarely needs a WebSocket.
:::

## Check yourself

:::quiz
? What does the browser send when an `EventSource` reconnects?
- The full list of events it has
+ The last event id it received
- A new WebSocket handshake
- Nothing, so events are lost
= `Last-Event-ID` lets the server continue from there, provided it keeps recent events.
? Which protection does the WebSocket handshake need that CORS will not provide?
- Compression
- A larger timeout
+ A check of the `Origin` header
- A `DELETE` method
= Any page can open a WebSocket to your host, and cookies go along. The server must reject unknown origins.
? 1,000 shoppers poll every 5 seconds and each gets one update per hour. What is the main problem?
+ Almost every response says "nothing new"
- Updates arrive out of order
- Polling cannot use TLS
- The server cannot return JSON
= That is 12,000 requests a minute for about 17 updates.
:::
