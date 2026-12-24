---
title: Enforcing authorization with tokens
part: 6
slides: 33, 36, 37, 38, 39
minutes: 13
summary: Tokens carry claims. Your backend makes the decision, on every object, every time. The most common serious API flaw is forgetting that second part.
---
## Tokens inform, backends decide

:::seq Two checks, in two places
App > Gateway: `GET /v1/orders/ord_1002` with Ana's token
Gateway > Gateway: Signature, expiry, scope `orders:read`
Gateway > Order service: Verified caller: usr_ana
Order service > Database: `WHERE id = 'ord_1002' AND user_id = 'usr_ana'`
Order service < Database: No row
App < Order service: `404 Not Found`
:::

The gateway can answer "may this kind of token call this kind of endpoint?". Only the service can answer "is this **her** order?", because only it has the data.

## Scopes are a ceiling, not a permission

A [[scope]] limits what an **app** may do for a user. It never gives the user more than they already have.

`effective access = app's scopes ∩ user's permissions ∩ rules for this object`

If Ana grants an app `orders:read`, it can read Ana's orders, not everybody's. Name scopes by resource and action (`orders:read`), keep them few, and make the consent screen readable: "See your orders", not `orders:read`.

:::note slide "1. Request access, 2. Get token"
The diagram shortens the flow: the token is issued by GitHub's **authorization server** after the user approves, and only then does the app call GitHub's API. The essential message is right: the app never sees the password, and the token says "read repositories" but not "delete repositories".
:::

:::note slide A JWT that expires after 24 hours
An earlier slide recommends 15 to 60 minutes, and that is the better advice. Roles inside a token are a snapshot: with 24 hours, someone removed from the admin group this morning remains an admin until tomorrow.
:::

## Broken object level authorization

[[BOLA]], also called IDOR, is number one in the [OWASP API Security Top 10](https://owasp.org/API-Security/editions/2023/en/0x11-t10/). The attack is to change an id in a URL.

```java Vulnerable
@GetMapping("/v1/orders/{id}")
OrderView get(@PathVariable String id) {
    return orders.findById(id).map(OrderView::from).orElseThrow(NotFound::new);
}
```
```java + Fixed: ownership is part of the query
@GetMapping("/v1/orders/{id}")
OrderView get(@PathVariable String id, @AuthenticationPrincipal Jwt user) {
    return orders.findByIdAndUserId(id, user.getSubject())
        .map(OrderView::from)
        .orElseThrow(NotFound::new); // same answer for "missing" and "not yours"
}
```

Random ids make guessing harder, but they are not a check. Ids leak through links, logs and screenshots.

:::widget rest access
:::

## Two relatives

- **Function level.** `DELETE /v1/products/{id}` is hidden in the interface but open in the API. Deny by default at the router.
- **Property level.** The response includes `supplierCost`, or the request accepts `role`. Use explicit request and response types.

## Make it hard to forget

```java A test that covers every endpoint with an id
@ParameterizedTest
@MethodSource("allEndpointsThatTakeAnOrderId")
void anotherCustomerGets404(HttpMethod method, String path) {
    client.method(method).uri(path, ANAS_ORDER)
        .headers(h -> h.setBearerAuth(tokenFor("usr_rui")))
        .exchange()
        .expectStatus().isNotFound();
}
```

Add row-level security in PostgreSQL as a safety net, so a forgotten `WHERE` returns nothing instead of everything.

:::interview Should authorization live in the gateway or in the services?
Both, with different jobs. The gateway validates the token and coarse scopes, which rejects most bad traffic cheaply. The service enforces object and business rules, because it has the data and because not all traffic comes through the gateway. A service that trusts "the gateway already checked" has no protection from a compromised neighbour. If rules repeat across services, share a policy engine or library, not the decision itself.
:::

## Practice

:::exercise write Repair a vulnerable handler
This Go handler returns any order to any signed-in user. Fix the query so that ownership is enforced, and answer the same way for missing and foreign orders. `userID(ctx)` returns the caller's id.
--start go
func (h *Handler) getOrder(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var o Order
	err := h.db.QueryRow(r.Context(),
		"SELECT id, status, total_cents FROM orders WHERE id = '"+id+"'").
		Scan(&o.ID, &o.Status, &o.TotalCents)
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	writeJSON(w, http.StatusOK, o)
}
--check The query filters by the owner :: /WHERE[^"`]*\buser_id\s*=\s*\$\d/i
--check The id is a parameter :: /\bid\s*=\s*\$\d/i
--check The caller's id comes from the context :: /userID\(\s*(r\.Context\(\)|ctx)\s*\)/
--check No rows gives a 404 :: /ErrNoRows[\s\S]*(StatusNotFound|404)/
--forbid No string concatenation in SQL :: /'"\s*\+|\+\s*id\b/
--forbid No raw error sent to the client :: /err\.Error\(\)/
--hint With pgx, a query without result returns `pgx.ErrNoRows`.
--solution
func (h *Handler) getOrder(w http.ResponseWriter, r *http.Request) {
	var o Order
	err := h.db.QueryRow(r.Context(),
		"SELECT id, status, total_cents FROM orders WHERE id = $1 AND user_id = $2",
		r.PathValue("id"), userID(r.Context())).
		Scan(&o.ID, &o.Status, &o.TotalCents)
	if errors.Is(err, pgx.ErrNoRows) {
		problem(w, http.StatusNotFound, "not-found", "Not found")
		return
	}
	if err != nil {
		h.log.ErrorContext(r.Context(), "get order", "err", err)
		problem(w, http.StatusInternalServerError, "internal", "Unexpected error")
		return
	}
	writeJSON(w, http.StatusOK, o)
}
--why Three flaws are gone: broken object level authorization, SQL injection and leaked internals.
:::

## Check yourself

:::quiz
? An app has the scope `orders:read` for Ana. Can it read Rui's orders?
- Yes, the scope says orders
+ No, the scope limits what it may do with Ana's own access
- Only during office hours
- Yes, if it knows the id
= Scopes intersect with the user's permissions and with the rules for each object.
? You replace numeric ids with UUIDs. Is BOLA fixed?
- Yes, nobody can guess a UUID
- Yes, if they are version 7
+ No, there is still no ownership check
- Only for GET requests
= Ids leak in links, logs and referrers. Unguessable is not the same as authorised.
? Where can "is this her order?" be answered reliably?
- In the access token
- At the CDN
- In the app's interface
+ In the service that owns the data
= Tokens cannot list every object, and anything the client checks can be bypassed.
:::
