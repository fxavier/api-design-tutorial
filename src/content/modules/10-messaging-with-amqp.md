---
title: Messaging with AMQP
part: 2
slides: 13
minutes: 13
summary: A broker lets services work together without being awake together. The price is that you must design for duplicates, delays and disorder.
---
## Producer, broker, consumer

A producer publishes to an **exchange**. Bindings decide which **queues** get a copy. Consumers read from queues at their own pace and acknowledge what they have finished. This is the AMQP 0-9-1 model used by RabbitMQ. AMQP 1.0 is a different protocol that shares the name.

:::seq An order is paid
Order service > Broker: Publish `order.paid`
Order service < Broker: Publisher confirm
Broker > Warehouse: Deliver a copy
Broker > Email: Deliver a copy
Warehouse > Broker: `ack`
Email x Broker: Crashes before `ack`
Broker > Email: Deliver again
Email > Broker: `ack`
:::

## Exchange types

:::widget amqp
:::

:::note slide "Direct 1:1, fanout 1:N"
Direct means the routing key must **equal** the binding key. If three queues bind with `order.paid`, a direct exchange copies the message to all three. One queue with several consumers is the 1:1 case: they share the work, and each message goes to one of them.
:::

## Design for duplicates

The email service in the diagram may have sent the email before it crashed. The broker cannot know, so it delivers again. This is [[at-least-once delivery]], and the consumer must make it harmless.

```java Consumer that tolerates duplicates (Spring)
@RabbitListener(queues = "warehouse")
@Transactional
void on(OrderPaid event) {
    // Same transaction as the reservation: both are saved, or neither is.
    int inserted = jdbc.sql("INSERT INTO processed_event(id) VALUES (:id) ON CONFLICT DO NOTHING")
        .param("id", event.eventId()).update();
    if (inserted == 0) return;
    stock.reserve(event.orderId(), event.items());
}
```

## Do not lose the event either

"Save the order, then publish" fails when the process dies in between. The [[transactional outbox]] writes the event into a table in the **same** database transaction, and a separate relay publishes it.

```sql Outbox
BEGIN;
INSERT INTO orders (id, status) VALUES ('ord_1001', 'paid');
INSERT INTO outbox (id, type, payload)
VALUES (gen_random_uuid(), 'order.paid', '{"orderId":"ord_1001"}');
COMMIT;
-- A relay reads the outbox, publishes, and marks rows as sent.
```

## Events are an API too

Give them a schema, a version and an owner. [AsyncAPI](https://www.asyncapi.com/docs/reference/specification/latest) does for messages what OpenAPI does for HTTP. Name events in the past tense, because they are facts: `order.paid`, not `sendEmail`.

:::note tip RabbitMQ or Kafka?
RabbitMQ suits task queues and flexible routing, and a message is gone once acknowledged. Kafka is a retained log: many consumers read at their own position, replay history and keep order within a partition. If you need replay or very high volume, choose Kafka. If you need to hand out jobs, RabbitMQ is simpler to run.
:::

:::interview How do you get exactly-once processing?
Across two systems you do not get exactly-once **delivery**. You get at-least-once delivery plus idempotent processing, which has the same effect. Use an outbox on the producer, a unique event id, and a deduplication record saved in the same transaction as the consumer's work. For external side effects such as sending email, pass the event id as an idempotency key, or accept a rare duplicate.
:::

## Practice

:::exercise write Bind the right keys
Baobab uses a **topic** exchange with keys such as `order.paid.eu`, `order.cancelled.mz` and `payment.failed.eu`. Write one binding key per line, in the form `queue: key`.

- `warehouse` receives paid orders from every region.
- `audit` receives everything about orders, whatever the depth.
- `eu-ops` receives every event that ends in `eu`.
--start yaml
warehouse:
audit:
eu-ops:
--check `warehouse` gets paid orders from any region :: /^warehouse:\s*["']?order\.paid\.[*#]["']?\s*$/m
--check `audit` gets every order event :: /^audit:\s*["']?order\.#["']?\s*$/m
--check `eu-ops` gets everything ending in `eu` :: /^eu-ops:\s*["']?(#|\*\.\*)\.eu["']?\s*$/m
--hint `*` is exactly one word, `#` is zero or more words.
--solution
warehouse: "order.paid.*"
audit: "order.#"
eu-ops: "#.eu"
--why Put the parts people filter on into the routing key, from general to specific. Try these keys in the router above.
:::

## Check yourself

:::quiz
? A consumer finishes its work and crashes before `ack`. What does the broker do?
- Deletes the message
+ Delivers the message again
- Moves it to another exchange
- Asks the producer to resend
= Without an acknowledgement the broker must assume the work was not done.
? The order is saved, then the process dies before publishing. Which pattern prevents the lost event?
- A fanout exchange
- A longer timeout
- A second broker
+ A transactional outbox
= The event is stored in the same transaction as the order, so it survives the crash.
? Which name fits an event best?
+ `order.paid`
- `sendConfirmationEmail`
- `processOrder`
- `emailService.run`
= An event states a fact. A command tells someone what to do, which couples the producer to the consumer.
:::
