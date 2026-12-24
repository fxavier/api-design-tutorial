---
title: Where APIs sit in the network stack
part: 2
slides: 3, 8, 9
minutes: 11
summary: Your API lives at the application layer, but the layers below decide its latency, its failure modes and some of its design.
---
## Layers, from your code down

| Layer | Examples | What it gives your API |
|---|---|---|
| Application | HTTP, WebSocket, AMQP, MQTT, gRPC | Meaning: methods, statuses, messages |
| Transport | TCP, UDP, QUIC | Delivery between two processes |
| Network | IPv4, IPv6 | Delivery between two machines |
| Data link | Ethernet, Wi-Fi | Delivery across one hop |
| Physical | Fibre, copper, radio | Bits |

:::note slide The diagram is labelled "OSI model"
What it shows is the five-layer teaching model used for TCP/IP. The [[OSI model]] has seven layers: it adds presentation and session between application and transport. The names still matter because people say "layer 4 load balancer" (sees TCP connections) and "layer 7 load balancer" (sees HTTP requests).
:::

gRPC deserves a footnote too. It is not a peer of HTTP: it runs **on top of** HTTP/2, so it sits a step above it inside the application layer.

## Encapsulation

:::flow What wraps your JSON
JSON body | Your data
HTTP | Method, path, headers
TLS | Encrypted records
TCP | Ports, order, retransmission
IP | Addresses
:::

Each layer adds its own header and knows nothing about the one inside. That is why a TCP load balancer cannot route by URL: it never opens the envelope.

## How protocols shape design

| Protocol trait | What it does to your API |
|---|---|
| HTTP has methods and status codes | You get CRUD, caching and safe retries as shared vocabulary |
| HTTP is request and response | The server cannot speak first, so updates need polling or push |
| WebSocket keeps a connection | You must design your own message types, errors and versions |
| gRPC needs HTTP/2 trailers | Browsers cannot call it directly without a proxy |
| AMQP decouples in time | The caller gets "accepted", never "done" |

:::note case Picking the wrong layer
Baobab's order service called the email service over HTTP during checkout. When email was slow, checkout was slow. The fix was not a faster email service but a different protocol: publish `order.paid` and let email consume it when it can.
:::

:::interview What is the difference between a layer 4 and a layer 7 load balancer?
Layer 4 forwards connections by address and port. It is fast, works for any protocol and cannot see requests. Layer 7 terminates HTTP, so it can route by path or header, retry safe requests and balance each request. The practical consequence: gRPC multiplexes many calls over one long connection, so a layer 4 balancer pins a client to a single server. Use layer 7 or client-side balancing.
:::

## Practice

:::exercise classify Which layer is speaking?
Each line comes from a Baobab incident channel. Decide which layer the problem belongs to.
--item `connection refused` on port 5432 => Transport :: The machine answered, but no process listens on that TCP port.
--item The API answers `415 Unsupported Media Type` => Application :: Media types are an HTTP concept.
--item No route to host 10.2.0.7 => Network :: IP cannot find a path to the address.
--item A GraphQL query fails with "Cannot query field" => Application :: The request arrived perfectly, its meaning is wrong.
--item Packets to the port time out after a firewall change => Transport :: The firewall rule filters by TCP port.
--item Two pods were given the same IP address => Network :: Addressing is the network layer's job.
--why Naming the layer first saves time: a 415 will never be fixed by the network team.
:::

## Check yourself

:::quiz
? Where does gRPC sit?
- At the transport layer, instead of TCP
- At the network layer
+ At the application layer, on top of HTTP/2
- Between IP and Ethernet
= It uses HTTP/2 streams and trailers, which themselves run over TLS and TCP.
? Why can a layer 4 load balancer not route `/orders` and `/products` to different services?
+ It never looks inside the HTTP request
- Paths are encrypted with the user's password
- It supports only UDP
- It can hold only one server
= It decides on addresses and ports. Paths belong to layer 7.
? Checkout is slow because email is slow. Which change removes the dependency in time?
- A bigger email server
- HTTP/3 between the services
- A shorter JSON payload
+ Publishing an event that email consumes later
= Faster calls still make checkout wait. A message broker lets it continue.
:::
