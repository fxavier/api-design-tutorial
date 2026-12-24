---
title: Caching
part: 4
slides: 2, 10
minutes: 13
summary: The fastest request is the one that never reaches you. HTTP caching is free infrastructure, provided you say precisely what may be stored and by whom.
---
## Where caches live

:::flow
Client | Private, one user
CDN | Shared, near users
Gateway | Shared, in your network
Service | Redis or memory
Database | Buffer cache
:::

The first two are controlled by your response headers, defined in [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111).

## Cache-Control, by example

| Response | Header | Why |
|---|---|---|
| Product | `public, max-age=60, stale-while-revalidate=300` | Everyone sees the same, and a minute old is fine |
| Order | `private, no-store` | Personal, must not be written to disk |
| Shopper's own profile | `private, no-cache` | Their browser may keep it, but must ask first |
| Versioned image | `public, max-age=31536000, immutable` | The URL changes whenever the content does |

:::note warn `no-cache` does not mean "do not cache"
It means "store it, but check with me before each use". The directive that forbids storing is `no-store`.
:::

## Validation: is my copy still good?

When a copy expires, the client asks with `If-None-Match`. If nothing changed, `304 Not Modified` saves the whole body.

:::seq An ETag round trip
Browser > CDN: `GET /v1/products/prd_1`
CDN > API: Not cached, forward
CDN < API: `200`, `ETag: "v1"`, `max-age=60`
Browser < CDN: `200`
Browser > CDN: After 60 s: `If-None-Match: "v1"`
CDN > API: `If-None-Match: "v1"`
Browser < API: `304`, no body, fresh for another 60 s
:::

`304` saves bandwidth, not necessarily work. If you load the product and serialise it just to compute the ETag, the server did everything except send it. Derive the ETag from a version column instead.

```go Cheap validation
func (h *Handler) getProduct(w http.ResponseWriter, r *http.Request) {
    id := r.PathValue("id")
    version, err := h.repo.Version(r.Context(), id) // index-only read
    if err != nil {
        h.fail(w, r, err)
        return
    }
    etag := fmt.Sprintf(`"%s-v%d"`, id, version)
    w.Header().Set("ETag", etag)
    w.Header().Set("Cache-Control", "public, max-age=60")
    if r.Header.Get("If-None-Match") == etag { // production code also handles lists, * and W/
        w.WriteHeader(http.StatusNotModified)
        return
    }
    p, err := h.repo.Product(r.Context(), id)
    if err != nil {
        h.fail(w, r, err)
        return
    }
    writeJSON(w, http.StatusOK, p)
}
```

## Vary, or leak

A cache key is normally method and URL. If the response also depends on `Accept-Language`, say so with `Vary: Accept-Language`, or French shoppers will get Portuguese text. If it depends on the user, mark it `private`. A personal response stored in a shared cache is a data breach, and it has happened to well-known companies.

## Invalidation

- **Expire.** Short `max-age`. Simple, and right for most things.
- **Purge by tag.** Tag responses `product-prd_1` and purge the tag on change. Most CDNs support it.
- **Change the URL.** For assets: `/img/kettle.8f3a.webp`.

When a popular entry expires, thousands of requests can hit the origin at the same instant. This is a [[cache stampede]]. `stale-while-revalidate`, request coalescing at the CDN, and a little random variation in expiry times prevent it.

:::interview Prices must be right, yet the product page must be fast. Can you cache it?
Separate display from commitment. The page can show a price up to 60 seconds old, purged on change. The checkout always reads the current price from the database, and if it differs, the shopper confirms the new amount. So the cache affects freshness on screen, never what is charged. Then add numbers: hit ratio, origin load, and how often shoppers see a changed price.
:::

## Practice

:::exercise classify Choose the caching policy
What should each response say?
--item `GET /v1/orders/ord_1001` => private, no-store :: Address and purchases are personal.
--item `GET /v1/products?category=kitchen` => public, max-age=60 :: Same for everyone, and a minute of delay is harmless.
--item `/assets/app.3f9c21.js` => public, immutable, one year :: The hash in the name changes with the content.
--item `POST /v1/oauth/token` => private, no-store :: Tokens must never be stored by a cache.
--item `GET /v1/categories` => public, max-age=60 :: Public and slow-changing. You could go longer.
--item `/img/kettle.8f3a.webp` => public, immutable, one year :: A new photo gets a new name.
--why Two questions decide it: is it the same for everyone, and how old may it be?
:::

## Check yourself

:::quiz
? What does `Cache-Control: no-cache` permit?
- Nothing may be stored
- Only CDNs may store it
+ Storing it, with a check before each reuse
- Storing it for one year
= Use `no-store` when nothing may be kept.
? The same URL returns text in the user's language. What is missing if users get the wrong one?
+ `Vary: Accept-Language`
- `ETag`
- `Retry-After`
- A larger `max-age`
= Without `Vary`, the cache believes one answer fits all.
? A `304` is returned, but server CPU stays high. Why?
- 304 responses are large
- The client ignores the ETag
- TLS is disabled
+ The full response is still built just to compute the ETag
= Compute it from a version or timestamp, before doing the expensive work.
:::
