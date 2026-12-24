---
title: Errors people can act on
part: 3
slides: 10, 20
minutes: 12
summary: An error has two readers, a program that must decide what to do, and a person who must fix something. Serve both with one format.
---
## One format: problem details

[RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) (which replaced RFC 7807) defines `application/problem+json`. Use it for every error, including those from your gateway.

```http A useful error
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://api.baobab.example/problems/validation-failed",
  "title": "Validation failed",
  "status": 422,
  "detail": "2 fields are invalid.",
  "instance": "/v1/orders",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "errors": [
    { "pointer": "/items/0/productId", "detail": "Product does not exist" },
    { "pointer": "/items/0/quantity", "detail": "Must be a whole number, 1 or more" }
  ]
}
```

| Member | For | Rule |
|---|---|---|
| `type` | Programs | A stable URI. Clients branch on this, never on the text |
| `title` | People | The same for every occurrence of the type |
| `detail` | People | About this occurrence, and how to fix it |
| `errors` | Forms | Every problem at once, with a [JSON Pointer](https://www.rfc-editor.org/rfc/rfc6901) |
| `traceId` | Support | Links the report to your logs |

`errors` and `traceId` are extensions, which the RFC explicitly allows.

## Validate in layers

:::flow
Syntax | Is it JSON? 400
Shape | Types, ranges, required fields. 422
Rules | Enough stock? Still cancellable? 409
Permission | Checked before revealing any of this
:::

Report every shape error in one response. A form that reveals its problems one at a time makes people submit it five times.

## What must never leave

Stack traces, SQL, class names, internal host names and library versions. Log them with the `traceId` and return a plain 500.

```java Spring Boot: one place for errors
@RestControllerAdvice
class ApiErrors extends ResponseEntityExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(ApiErrors.class);

    @ExceptionHandler(OrderNotCancellable.class)
    ProblemDetail notCancellable(OrderNotCancellable e) {
        var p = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
        p.setType(URI.create("https://api.baobab.example/problems/order-not-cancellable"));
        p.setTitle("Order cannot be cancelled");
        return p;
    }

    @ExceptionHandler(Exception.class)
    ProblemDetail unexpected(Exception e) {
        log.error("Unhandled exception", e);       // details stay here
        return ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR,
            "Something failed on our side. Quote the trace id if you contact support.");
    }
}
```
```go + Go
type Problem struct {
    Type   string       `json:"type"`
    Title  string       `json:"title"`
    Status int          `json:"status"`
    Detail string       `json:"detail,omitempty"`
    Errors []FieldError `json:"errors,omitempty"`
}

func writeProblem(w http.ResponseWriter, p Problem) {
    w.Header().Set("Content-Type", "application/problem+json")
    w.WriteHeader(p.Status)
    _ = json.NewEncoder(w).Encode(p) // headers are sent, so nothing useful is left to do on failure
}
```

:::note tip Say whether to retry
Clients need three signals: can I retry (`503`, `429`), when (`Retry-After`), and is it safe ([idempotency](#/m/idempotency-and-concurrency)). If your errors answer these, client code becomes short.
:::

:::interview How would you standardise errors across 30 services?
Adopt problem details as the single format, enforce it in the shared gateway and in contract tests, and publish a registry of `type` URIs, each with an owner and a page explaining the cause and the fix. Map internal exceptions in one handler per service. Migrate by adding the new format behind `Accept: application/problem+json` first, so existing clients keep working. Track the most frequent types: they are a list of what your API makes hard.
:::

## Practice

:::exercise write Turn a bad error into a good one
A partner gets this when ordering 5 kettles while 2 remain. Rewrite it as `application/problem+json`, with type URI `https://api.baobab.example/problems/out-of-stock`.
--start http
HTTP/1.1 200 OK
Content-Type: application/json

{ "success": false, "msg": "ERR_47: StockException at Inventory.java:118" }
--check The status is 409 :: /^HTTP\/1\.1 409\b/m
--check The media type is `application/problem+json` :: /^Content-Type:\s*application\/problem\+json/mi
--check `type` is the agreed URI :: /"type"\s*:\s*"https:\/\/api\.baobab\.example\/problems\/out-of-stock"/
--check It has a `title` :: /"title"\s*:\s*"[^"]+"/
--check `status` repeats 409 as a number :: /"status"\s*:\s*409\b/
--check `detail` says how many are left :: /"detail"\s*:\s*"[^"]*\b(2|two)\b[^"]*"/i
--forbid No internals leak :: /\.java|Exception|ERR_47/
--hint The detail should let a person fix the order: what is left, and of what.
--solution
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "https://api.baobab.example/problems/out-of-stock",
  "title": "Out of stock",
  "status": 409,
  "detail": "Only 2 of Copper kettle left. Lower the quantity to order now."
}
--why The program branches on `type`, the shopper reads `detail`, and an attacker learns nothing.
:::

## Check yourself

:::quiz
? Which member should client code branch on?
- `title`
+ `type`
- `detail`
- `traceId`
= Text gets reworded and translated. The type URI is the stable identifier.
? A request has three invalid fields. How many errors should the response contain?
- One, the first
- None, only a status
+ Three
- One per retry
= Reporting everything at once saves two more round trips and a frustrated user.
? An unexpected exception reaches the handler. What goes to the client?
- The exception message
- The stack trace, encoded in base64
- 200 with an empty body
+ A generic 500 with a trace id
= Internals help attackers. The trace id lets support find the full story in the logs.
:::
