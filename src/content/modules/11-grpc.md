---
title: gRPC and Protocol Buffers
part: 2
slides: 14
minutes: 12
summary: Typed calls with generated clients, deadlines and streaming over HTTP/2. A strong choice between your own services, and an awkward one for browsers.
---
## The contract is code

```proto inventory.proto
syntax = "proto3";
package baobab.inventory.v1;

service Inventory {
  rpc Reserve (ReserveRequest) returns (ReserveResponse);
  rpc WatchStock (WatchStockRequest) returns (stream StockLevel);
}

message ReserveRequest {
  string order_id = 1;            // also the idempotency key
  repeated Line lines = 2;
}
message Line { string product_id = 1; int32 quantity = 2; }
message ReserveResponse { string reservation_id = 1; }
message WatchStockRequest { repeated string product_ids = 1; }
message StockLevel { string product_id = 1; int32 available = 2; }
```

From this file `protoc` or `buf` generates a client and a server interface in Java, Go, Python, TypeScript and more. A renamed method is a compile error, not a surprise in production.

## Why it is compact

:::widget protobuf
:::

## Four call types

| Type | Shape | At Baobab |
|---|---|---|
| Unary | One request, one response | Reserve stock |
| Server streaming | One request, many responses | Watch stock levels |
| Client streaming | Many requests, one response | Upload a day of scanner readings |
| Bidirectional | Both, independently | Courier location and new instructions |

## Deadlines and status codes

The most useful habit gRPC teaches is the [[deadline]]. The caller says how long it will wait, and the remaining time travels with the call, so a service three hops down knows when its work has become pointless.

```go Client with a deadline
ctx, cancel := context.WithTimeout(ctx, 300*time.Millisecond)
defer cancel()

res, err := inventory.Reserve(ctx, &pb.ReserveRequest{OrderId: id, Lines: lines})
switch status.Code(err) {
case codes.OK:
    return res.ReservationId, nil
case codes.FailedPrecondition: // not enough stock: retrying will not help
    return "", ErrOutOfStock
case codes.Unavailable, codes.DeadlineExceeded: // safe to retry: order_id makes it idempotent
    return "", ErrTryLater
default:
    return "", fmt.Errorf("reserve %s: %w", id, err)
}
```

gRPC has its own [status codes](https://grpc.io/docs/guides/status-codes/), sent in HTTP/2 trailers. The HTTP status is normally 200 even when the call failed, so your monitoring must read `grpc-status`.

## Evolving a schema

- Never change or reuse a field number. Mark removed ones `reserved`.
- Never change the type of a field, with a few documented exceptions.
- New fields are safe: old readers skip numbers they do not know.
- In proto3 a missing number reads as `0`. Use `optional` when "not sent" differs from "zero".

:::note warn Browsers and load balancers
Browsers do not expose HTTP/2 trailers, so they need gRPC-Web or Connect, or a REST gateway in front. And since one connection carries many calls, a layer 4 load balancer sends them all to one server. Balance per request instead.
:::

:::interview When would you not use gRPC?
For a public API, where partners expect `curl`, JSON and OpenAPI. For responses that benefit from HTTP caching, since gRPC calls are POST requests. For a small team without protobuf tooling, where the build cost outweighs the benefit. It shines with many internal services in several languages, high call volumes or streaming.
:::

## Practice

:::exercise write Evolve a message safely
Baobab is removing `legacy_sku` (field 3) from this message and adding an optional whole-number `weight_grams`. Old clients are still running. Edit the message.
--start proto
message Product {
  string id = 1;
  string name = 2;
  string legacy_sku = 3;
  int64 price_cents = 4;
}
--check Number 3 is reserved :: /reserved\s+[^;"]*\b3\b/
--check The new field is optional :: /optional\s+(u?int(32|64))\s+weight_grams\s*=\s*\d+/
--check It uses a number never used before :: /weight_grams\s*=\s*([5-9]|[1-9]\d+)\s*;/
--check Existing numbers stay the same :: /string id\s*=\s*1\s*;[\s\S]*string name\s*=\s*2\s*;[\s\S]*int64 price_cents\s*=\s*4\s*;/
--forbid `legacy_sku` is no longer a field :: /string\s+legacy_sku\s*=/
--hint Reserve the name too, so nobody brings it back with a different meaning.
--solution
message Product {
  reserved 3;
  reserved "legacy_sku";

  string id = 1;
  string name = 2;
  int64 price_cents = 4;
  optional int32 weight_grams = 5;
}
--why If number 3 were reused, old messages would be decoded as the wrong field, with no error.
:::

## Check yourself

:::quiz
? What travels on the wire to identify a protobuf field?
- Its name
+ Its number
- Its position in the file
- A hash of its type
= That keeps messages small, and it is why numbers can never be reused.
? Checkout calls Pricing with a 300 ms deadline, and Pricing calls Tax after 250 ms. What should Tax receive?
- A fresh 300 ms
- No deadline
+ About 50 ms
- 550 ms
= The deadline belongs to the whole chain. After it passes, nobody is waiting for the answer.
? Your HTTP dashboard shows 100% success for a gRPC service that is failing. Why?
- gRPC never fails
- The dashboard is cached
- Errors are sent by email
+ The real result is in `grpc-status`, not in the HTTP status
= Collect `grpc-status` per method.
:::
