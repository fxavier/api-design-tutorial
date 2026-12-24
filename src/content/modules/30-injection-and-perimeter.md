---
title: Injection, firewalls and VPNs
part: 7
slides: 40
minutes: 13
summary: Injection happens when data is read as code. Firewalls and VPNs reduce who can try. Only fixing the code removes the hole.
---
## SQL injection

:::widget sqli
:::

The first payload turns the condition into "always true". The second one reads another table. Escaping quotes by hand is not the answer. **Parameters** are: the SQL text is parsed first, and the value arrives separately.

```java Vulnerable
String sql = "SELECT * FROM products WHERE name = '" + name + "'";
```
```java + Safe
List<Product> found = jdbc.sql("SELECT id, name, price_cents FROM products WHERE name = :name")
    .param("name", name)
    .query(Product.class).list();
```
```go + Safe, including a dynamic sort
// Identifiers cannot be parameters, so choose them from a fixed list.
var sortColumns = map[string]string{"name": "name", "price": "price_cents"}

col, ok := sortColumns[r.URL.Query().Get("sort")]
if !ok {
    problem(w, http.StatusBadRequest, "invalid-parameter", "Unknown sort field")
    return
}
rows, err := db.Query(ctx, "SELECT id, name FROM products WHERE category = $1 ORDER BY "+col, category)
```

An ORM helps until someone concatenates into a native query or a JPQL string. Search for those in code review.

## NoSQL injection

With MongoDB the input may be an **object** instead of a string:

```js Vulnerable: the body decides the query
// Body: { "email": "ana@baobab.example", "resetCode": { "$ne": null } }
db.users.findOne({ email: req.body.email, resetCode: req.body.resetCode }) // matches any code
```
```js + Safe: check the type first
const Body = z.object({ email: z.string().email(), resetCode: z.string().length(8) })
const { email, resetCode } = Body.parse(req.body) // throws on an object
db.users.findOne({ email, resetCode })
```

The same idea appears in shell commands, LDAP filters, templates and prompts sent to language models. Wherever data meets an interpreter, keep the two apart.

## Validate at the door

Validate every request against the contract: types, lengths, ranges, allowed values, maximum body size. This reduces the attack surface, but it does not replace parameters: `O'Brien` is a perfectly valid name that breaks a concatenated query.

## Firewalls

| Kind | Sees | Good for |
|---|---|---|
| Network firewall, security group | Addresses and ports | Only the load balancer reaches the service, only the service reaches the database |
| Web application firewall ([[WAF]]) | HTTP requests | Known attack patterns, emergency patches, bots |

A WAF guesses from patterns, so it has false positives and can be bypassed. Use it to buy time while you fix the code. And do not forget outgoing traffic: a service that can reach only the hosts it needs is much harder to use for stealing data.

## VPNs

A [[VPN]] keeps internal APIs off the public internet. That is useful for back offices and databases, but it is not authentication. "Inside the network" is a place, not an identity, and one infected laptop is inside. The [[zero trust]] approach authenticates and authorises every request, wherever it comes from. Use a VPN as an extra layer, never as the only one.

:::note slide "7 techniques to protect your APIs"
A good start, but the list leaves out what goes wrong most often. In OWASP's API Top 10, broken object level authorization comes first and broken authentication second. If you have one week for security, spend it on [authorization tests](#/m/enforcing-authorization).
:::

:::interview How would you secure an API that is about to go public?
Work in layers and give a reason for each. Edge: TLS, DDoS protection, WAF, coarse limits. Gateway: token validation, quotas, schema validation. Service: object-level authorization, parameterised queries, explicit response types. Data: least-privilege accounts, encryption, no secrets in code. Operations: dependency scanning, audit logs, alerts on 401, 403 and 429 rates, and a tested way to revoke keys. Then rank the work with a short threat model: what would hurt most, and who would try it.
:::

## Practice

:::exercise write Close the hole
Rewrite this Java method so it cannot be injected, using Spring's `JdbcClient` in the field `jdbc`. Keep the sort option, with `name` and `price` (column `price_cents`) as the only choices.
--start java
List<Product> search(String category, String sort) {
    return jdbc.sql("SELECT id, name, price_cents FROM products WHERE category = '"
            + category + "' ORDER BY " + sort)
        .query(Product.class).list();
}
--check The category is a parameter :: /category\s*=\s*(:\w+|\?)/
--check The parameter is bound :: /\.param\(\s*("\w+"\s*,\s*)?category\s*\)|\.params?\([^)]*category/
--check The sort is chosen from fixed values :: /switch\s*\(\s*sort\s*\)|Map\.of\(|"price"\.equals\(\s*sort|"name"\.equals\(\s*sort/
--check `price` maps to `price_cents` :: /"price"[\s\S]{0,40}"price_cents"/
--check Unknown values are refused :: /throw\s+new|orElseThrow/
--forbid No category concatenated into SQL :: /'"\s*\n?\s*\+\s*category/
--hint A `switch` expression with a `default` that throws is short and clear.
--solution
List<Product> search(String category, String sort) {
    String column = switch (sort) {
        case "name" -> "name";
        case "price" -> "price_cents";
        default -> throw new InvalidParameter("sort must be name or price");
    };
    return jdbc.sql("SELECT id, name, price_cents FROM products WHERE category = :category ORDER BY " + column)
        .param("category", category)
        .query(Product.class).list();
}
--why Values become parameters, and identifiers come from your own constants. User text never reaches the SQL parser.
:::

## Check yourself

:::quiz
? Why do parameterised queries stop SQL injection?
- They escape quotes more carefully
+ The value is sent separately and never parsed as SQL
- They encrypt the input
- They reject words such as SELECT
= The structure of the statement is fixed before the value arrives.
? You need `ORDER BY` a column chosen by the user. What is safe?
- Passing the column name as a parameter
- Removing spaces from it
+ Mapping the input to a fixed list of columns
- Putting it in quotes
= Placeholders stand for values, not identifiers, so the choice must come from your code.
? An internal API is reachable only through the VPN. Does it still need authentication?
- No, the VPN did it
- Only for POST requests
- Only during office hours
+ Yes, the network says where a call comes from, not who makes it
= One compromised device or service inside the network would otherwise have full access.
:::
