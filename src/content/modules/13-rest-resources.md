---
title: Modelling REST resources
part: 3
slides: 7, 20
minutes: 14
summary: Name things with nouns, let HTTP supply the verbs, and give state changes a proper home.
---
## Nouns in the URL, verbs in the method

```http Avoid
GET  /getUser/123
POST /users/123/delete
GET  /createOrder?product=7
```
```http + Prefer
GET    /users/123
DELETE /users/123
POST   /orders
```

The third example on the left is a real hazard, not a matter of taste. `GET` is safe by definition, so link previews, crawlers and prefetchers call it freely, and each call would create an order.

## A resource map for the shop

| Resource | Collection | Item |
|---|---|---|
| Products | `GET` `POST /v1/products` | `GET` `PATCH` `DELETE /v1/products/{id}` |
| Orders | `GET` `POST /v1/orders` | `GET /v1/orders/{id}` |
| Cancellation | | `POST /v1/orders/{id}/cancellation` |
| A user's orders | `GET /v1/users/{id}/orders` | Use `/v1/orders/{id}` |

Rules that keep it predictable:

- Plural nouns: `/orders`, `/orders/ord_1001`.
- Lower case with hyphens: `/gift-cards`.
- Nest one level, to show ownership. Beyond that, give the thing its own top-level path. `/users/7/orders/9/items/3/reviews` forces every caller to know four ids.
- Hierarchy in the path, options in the query string.

## Actions that are not CRUD

Cancelling an order is not `DELETE`: the order still exists, for the customer and for the accountant. Three honest options:

| Option | Example | When |
|---|---|---|
| Change a field | `PATCH {"status":"cancelled"}` | The state is simple and has no side effects |
| Create a resource | `POST /orders/{id}/cancellation` | The action has data of its own: reason, author, time |
| Process endpoint | `POST /price-quotes` | A calculation, where nothing obvious is stored |

**Recommendation:** choose the second for business actions. It can be authorised separately, carries a reason, and leaves room for `GET /orders/{id}/cancellation` later.

```java Spring Boot
@RestController
@RequestMapping("/v1/orders")
class OrderController {
    private final OrderService orders;
    OrderController(OrderService orders) { this.orders = orders; }

    @PostMapping
    ResponseEntity<OrderView> place(@Valid @RequestBody PlaceOrder cmd,
            @RequestHeader("Idempotency-Key") String key, @AuthenticationPrincipal Jwt user) {
        OrderView order = orders.place(user.getSubject(), key, cmd);
        return ResponseEntity.created(URI.create("/v1/orders/" + order.id())).body(order);
    }

    @PostMapping("/{id}/cancellation")
    OrderView cancel(@PathVariable String id, @AuthenticationPrincipal Jwt user) {
        return orders.cancel(id, user.getSubject()); // throws -> 404 or 409 problem+json
    }
}
```
```go + Go (net/http, 1.22 or later)
mux := http.NewServeMux()
mux.HandleFunc("GET /v1/orders/{id}", h.getOrder)
mux.HandleFunc("POST /v1/orders", h.placeOrder)
mux.HandleFunc("POST /v1/orders/{id}/cancellation", h.cancelOrder)

func (h *Handler) cancelOrder(w http.ResponseWriter, r *http.Request) {
    order, err := h.orders.Cancel(r.Context(), r.PathValue("id"), userID(r.Context()))
    switch {
    case errors.Is(err, ErrNotFound): // also when it belongs to someone else
        problem(w, http.StatusNotFound, "not-found", "Not found")
    case errors.Is(err, ErrNotCancellable):
        problem(w, http.StatusConflict, "order-not-cancellable", "Order cannot be cancelled")
    case err != nil:
        h.log.ErrorContext(r.Context(), "cancel order", "err", err)
        problem(w, http.StatusInternalServerError, "internal", "Unexpected error")
    default:
        writeJSON(w, http.StatusOK, order)
    }
}
```

:::note warn Do not bind requests to your entities
If the request body maps straight onto the database entity, a client can send `"priceCents": 1` or `"role": "admin"` and have it saved. This is [[mass assignment]]. Accept a dedicated request type with only the fields a client may set.
:::

:::interview How strictly do you follow REST? What about HATEOAS?
Most "REST" APIs use resources, methods and status codes but not hypermedia, which Fielding considers essential to REST. Links pay off when the server controls a workflow: a `cancel` link that appears only while cancelling is possible removes business rules from clients. For typical JSON APIs with an OpenAPI contract, consistent resources plus pagination links give most of the benefit. Say which level you chose and why.
:::

## Practice

:::exercise write Repair a legacy URL scheme
Rewrite each legacy call as a method and path, one per line and in this order. Keep the `/v1` prefix.

1. `GET /v1/getProduct?id=prd_7`
2. `POST /v1/product/delete/prd_7`
3. `POST /v1/doCreateOrder`
4. `GET /v1/cancelOrder?id=ord_1001`
5. `GET /v1/orderListForUser/usr_ana`
--start http
GET /v1/getProduct?id=prd_7
POST /v1/product/delete/prd_7
POST /v1/doCreateOrder
GET /v1/cancelOrder?id=ord_1001
GET /v1/orderListForUser/usr_ana
--check 1. Reads one product :: /^\s*GET\s+\/v1\/products\/prd_7\s*$/m
--check 2. Deletes one product :: /^\s*DELETE\s+\/v1\/products\/prd_7\s*$/m
--check 3. Creates an order :: /^\s*POST\s+\/v1\/orders\s*$/m
--check 4. Cancels without `GET` :: /^\s*POST\s+\/v1\/orders\/ord_1001\/cancell?ations?\s*$/m
--check 5. Lists a user's orders :: /^\s*GET\s+(\/v1\/users\/usr_ana\/orders|\/v1\/orders\?userId=usr_ana)\s*$/m
--forbid No verbs remain in the paths :: /\/(get|do|create|delete|cancelOrder|orderList)/i
--hint For number 4, think of the cancellation as a thing you create.
--solution
GET /v1/products/prd_7
DELETE /v1/products/prd_7
POST /v1/orders
POST /v1/orders/ord_1001/cancellation
GET /v1/users/usr_ana/orders
--why Number 4 was the dangerous one: a crawler following links could have cancelled orders.
:::

## Check yourself

:::quiz
? Why not cancel an order with `DELETE /orders/{id}`?
- DELETE is slow
+ The order still exists after being cancelled
- DELETE cannot carry a token
- Only administrators may use DELETE
= Cancelling is a state change with history. Deleting says the resource is gone.
? Which path is the best design?
- `/users/7/orders/9/items/3`
- `/getItemOfOrder/9/3`
+ `/orders/9/items`
- `/order_items_list?o=9`
= One level of nesting shows ownership. Deeper paths force callers to carry ids they do not need.
? A client sends `{"name":"Lamp","verified":true}` and `verified` is saved. What went wrong?
- The client used the wrong method
- The JSON was malformed
- A missing index
+ The request was bound directly to the entity
= Mass assignment. Use a request type that lists the fields clients may set.
:::
