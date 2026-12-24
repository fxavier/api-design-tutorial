---
title: RBAC, ABAC and ACL
part: 6
slides: 31, 32, 33, 34, 35
minutes: 13
summary: Three ways to decide who may do what. Real systems layer them, with roles for the coarse cut and attributes or relationships for the rest.
---
## The decision

Every authorization check is a function of four inputs: **subject**, **action**, **resource** and **context**. The models differ in which of these they look at.

| Model | Decides by | Strength | Weakness |
|---|---|---|---|
| [[RBAC]] | The subject's role | Easy to explain and audit | Cannot express "own orders only" |
| [[ABAC]] | Attributes of all four | Very expressive | Hard to answer "who can see this?" |
| [[ACL]] | A list on each resource | Precise sharing | Many lists to maintain |

:::widget policy
:::

Try this: as Sofia from support, refund €120 at 14:00. Then raise the amount to €300, and then switch on MFA.

## RBAC, and its failure mode

Check **permissions** in code, never role names. `hasPermission("orders:refund")` survives a reorganisation, while `role == "support"` is copied into forty places.

The failure mode is [[role explosion]]: `support-pt`, `support-pt-senior`, `support-mz-weekend`. When a role name contains a region, a team or an amount, you have an attribute pretending to be a role. The slide's "Admin of Team A" is the same signal: a role plus a scope, stored as two fields.

## ABAC

```ts The policy in the simulator
if (action === 'delete') return deny('orders are kept for audit')
if (subject.id === order.owner && action === 'read') return allow()
if (subject.role === 'support' || subject.role === 'admin') {
  if (subject.region !== order.region) return deny('other region')
  if (action === 'refund' && order.amount > 200 && !subject.mfa) return deny('needs MFA')
  if (action === 'refund' && !officeHours(now)) return deny('outside office hours')
  return allow()
}
return deny('no rule matched')
```

Two properties to keep in any policy: **deny by default**, and **an explicit deny wins**. Test policies like code, with a table of cases.

## ACL and relationships

An ACL is right when users themselves decide who has access, as in shared documents. When sharing gets hierarchical (a folder in a team in an organisation), lists stop scaling, and relationship-based access control takes over. Google's [Zanzibar paper](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/) describes it, and OpenFGA and SpiceDB implement the idea.

## Where to start

:::note tip Recommendation
Begin with RBAC using fine-grained permissions, plus an ownership check in every query. Add attributes when a rule needs region, amount or time. Bring in a policy engine such as OPA or Cedar, or a relationship service, when several services must share the same rules, not before.
:::

:::interview Design access control for a multi-tenant SaaS product.
Isolate tenants first: `tenant_id` comes from the token, never from the request, and is applied in one place, ideally backed by row-level security in the database. Inside a tenant, use roles that map to permissions, editable by the tenant's admin. Add ownership and sharing where the product needs them. Log every decision with subject, action, resource and result. Then prove isolation with automated tests that call every endpoint with another tenant's token.
:::

## Practice

:::exercise classify Which model fits the rule?
Choose the simplest model that can express each rule.
--item Catalogue editors may change products => RBAC :: It depends on nothing but the job.
--item A shopper shares a wish list with two friends => ACL :: The owner names people for one resource.
--item Refunds above €200 need MFA => ABAC :: It depends on the amount and on how the user signed in.
--item Only administrators manage users => RBAC :: A plain role.
--item Support sees only orders from its own region => ABAC :: It compares an attribute of the subject with one of the resource.
--item Three named auditors can open one specific report => ACL :: A short list on a single resource.
--why If the rule mentions only the job, use a role. If it compares values, use attributes. If it names people per item, use a list.
:::

:::exercise write Write a tenant-safe query
Support staff fetch an order by id. Write the PostgreSQL query on `orders (id, tenant_id, region, status, total_cents)` so that a wrong tenant or region returns no row. Parameters: `$1` order id, `$2` tenant from the token, `$3` region of the staff member.
--start sql
SELECT * FROM orders WHERE id = $1;
--check Filters by id :: /\bid\s*=\s*\$1/i
--check Filters by tenant :: /tenant_id\s*=\s*\$2/i
--check Filters by region :: /region\s*=\s*\$3/i
--check Combines them with `AND` :: /AND[\s\S]*AND/i
--forbid No `SELECT *` :: /SELECT\s+\*/i
--forbid No `OR` that could widen access :: /\bOR\b/i
--hint List the columns you need. A new sensitive column should not appear in responses by itself.
--solution
SELECT id, status, total_cents
FROM orders
WHERE id = $1
  AND tenant_id = $2
  AND region = $3;
--why Forbidden and missing rows look the same, so the API answers 404 to both and leaks nothing.
:::

## Check yourself

:::quiz
? A new role called `support-pt-evening` is requested. What does it suggest?
- RBAC is working well
- The company needs more administrators
+ Region and time should be attributes, not role names
- An ACL is missing
= This is role explosion: every combination of attributes becomes one more role.
? No rule in the policy matches the request. What should happen?
+ Deny
- Allow, and log it
- Ask the client
- Use the last decision
= Deny by default. A forgotten rule should cause a support ticket, not a leak.
? Why check permissions rather than role names in code?
- Permissions are shorter
- Roles cannot be stored in tokens
- It runs faster
+ Roles can be reorganised without changing code
= The mapping from role to permission is data. The check in the code stays the same.
:::
