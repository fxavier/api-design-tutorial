---
title: Filtering, sorting and pagination
part: 3
slides: 20
minutes: 13
summary: Every list grows. Decide on limits, order and cursors on the first day, because adding them later breaks clients.
---
## Never return "all"

An endpoint that returns every product works with 24 products and fails with 240,000. Adding pagination later is a breaking change: clients that expected everything silently get the first page. So page from the start, with a default and a maximum.

```http A list request worth copying
GET /v1/products?category=kitchen&sort=-priceCents&limit=25 HTTP/1.1
```
```http + Its response
HTTP/1.1 200 OK
Link: </v1/products?category=kitchen&sort=-priceCents&limit=25&cursor=eyJzIjoi...>; rel="next"

{
  "data": [ { "id": "prd_3", "name": "Chef knife", "priceCents": 7900 } ],
  "nextCursor": "eyJzIjoi..."
}
```

Wrap the array in an object. A bare `[...]` leaves no room for `nextCursor` later.

:::note slide "GET /products?page=3&limit=25&sort=price:desc"
A clear improvement on no options at all. But `page=3` is offset pagination, which has the two problems below. For lists that change while people read them, prefer a cursor.
:::

## Offset or cursor

:::widget paging
:::

| | Offset | Cursor |
|---|---|---|
| Jump to page 40 | Yes | No |
| Stable while data changes | No, repeats or skips | Yes |
| Cost of a deep page | Reads and throws away every earlier row | Same as page 1, with an index |
| Good for | Small admin tables | Feeds, exports, public APIs |

## Keyset pagination in SQL

A cursor is the sort values of the last row, encoded. The id breaks ties, so the order is total.

```sql The query behind sort=-priceCents
SELECT id, name, price_cents
FROM products
WHERE category = $1
  AND (price_cents, id) < ($2, $3)   -- values from the cursor
ORDER BY price_cents DESC, id DESC
LIMIT 26;                            -- one extra row: is there a next page?

CREATE INDEX ON products (category, price_cents DESC, id DESC);
```

Make the cursor opaque (base64url is enough) and say so in the docs. If clients build their own cursors, you can never change the format. Include the sort order, and reject a cursor used with a different one.

## Filters without regrets

- Allow a fixed list of filters and sort fields. Each one is a query you must keep fast.
- Reject unknown parameters with `400`. `?categry=kitchen` should not quietly return the whole shop.
- Name ranges clearly: `minPrice` and `maxPrice`.
- `totalCount` is expensive on large tables. Offer it on request, or as an estimate.

:::widget rest lists
:::

:::interview How do you page a list sorted by a column that is not unique?
Add a unique tiebreaker, usually the primary key, to both `ORDER BY` and the cursor, and compare them as a tuple: `(price, id) < (?, ?)`. Without it, rows with the same price can be skipped or repeated at page borders. Back it with a composite index in the same order. If the sort column can be null, decide where nulls go, because tuple comparison with null yields null.
:::

## Practice

:::exercise write Write the keyset query
Shoppers read reviews newest first, 20 per page. The last review they saw was created at `$2` with id `$3`, for product `$1`. Write the query for the next page on table `reviews (id, product_id, created_at, rating, body)`.
--start sql
SELECT id, rating, body, created_at
FROM reviews
WHERE product_id = $1
ORDER BY created_at DESC
LIMIT 20 OFFSET 20;
--check Compares `created_at` and `id` with the cursor :: /\(\s*created_at\s*,\s*id\s*\)\s*<\s*(ROW\s*)?\(\s*\$2\s*,\s*\$3\s*\)|created_at\s*<\s*\$2\s+OR\s+\(?\s*created_at\s*=\s*\$2\s+AND\s+id\s*<\s*\$3/i
--check Sorts by both columns, descending :: /ORDER\s+BY\s+created_at\s+DESC\s*,\s*id\s+DESC/i
--check Filters by product :: /product_id\s*=\s*\$1/i
--check Limits to 20, or 21 to detect a next page :: /LIMIT\s+(20|21)\b/i
--forbid No `OFFSET` :: /\bOFFSET\b/i
--hint PostgreSQL can compare tuples: `(a, b) < ($2, $3)`.
--solution
SELECT id, rating, body, created_at
FROM reviews
WHERE product_id = $1
  AND (created_at, id) < ($2, $3)
ORDER BY created_at DESC, id DESC
LIMIT 21;
--why With an index on `(product_id, created_at DESC, id DESC)`, page 1,000 costs the same as page 1.
:::

## Check yourself

:::quiz
? Someone is on page 1 when three new orders arrive. With offset pagination, what does page 2 show?
- Exactly the next orders
- An error
+ Three orders they have already seen
- Only the three new orders
= Every row moved down three places, so the offset now points at rows from page 1.
? Why reject an unknown query parameter?
+ A typo would otherwise return wrong data that looks right
- Unknown parameters slow down the database
- HTTP forbids them
- It makes URLs shorter
= `?categry=kitchen` that is ignored returns everything, and nobody notices for weeks.
? What should a cursor contain?
- The page number
- The SQL query
- The user's password
+ The sort values and the id of the last row
= Enough to say "continue after this row", plus the sort order for validation.
:::
