---
title: Versioning and evolution
part: 3
slides: 20
minutes: 12
summary: The best version is the one you never need. Learn what you can change safely, and how to version when you cannot.
---
## Compatible or breaking?

| Change | Compatible? |
|---|---|
| Add an endpoint, an optional parameter or a response field | Yes, if clients ignore unknown fields |
| Add a value to an enum in responses | **Risky**, strict clients fail on it |
| Make an optional request field required | Breaking |
| Remove or rename a field, or change its type | Breaking |
| Tighten validation | Breaking for whoever relied on it |
| Change the default sort order or page size | Breaking, and easy to miss |

Clients must do their part by being [[tolerant reader|tolerant readers]]: ignore unknown fields, and treat unknown enum values as "other". Put it in your documentation, because Java and Kotlin clients often fail on unknown properties unless told otherwise.

## Four places for a version

| Where | Example | For | Against |
|---|---|---|---|
| Path | `/v1/orders` | Visible, easy to route and cache | The same order gets two URLs |
| Header | `Baobab-Version: 2026-12-01` | Fine-grained, per client | Invisible in logs and browsers unless you add it |
| Media type | `Accept: application/vnd.baobab.v2+json` | Pure HTTP | Hard for casual users |
| Query | `?version=2` | Easy to try | Mixes up with real parameters |

**Recommendation:** one major version in the path, `/v1`, and compatible changes inside it for as long as possible. Date-based versions, the approach Stripe popularised, suit companies with thousands of integrations and the discipline to maintain a transformation layer.

## Expand and contract

Most "we need v2" moments are one field in disguise. Change it in steps instead:

:::seq Splitting `name` into two fields without v2
API > Clients: 1. Add `givenName` and `familyName`, keep `name`
Clients > API: 2. Clients move over, usage is measured
API > Clients: 3. Mark `name` as deprecated
Clients > API: 4. Nobody reads `name` any more
API > Clients: 5. Remove it in the next major version
:::

## Catch breaks before your users do

```yaml CI: fail on breaking changes
name: contract
on: pull_request
jobs:
  breaking:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - run: git show origin/main:openapi.yaml > base.yaml
      - run: docker run --rm -v "$PWD:/specs" tufin/oasdiff breaking /specs/base.yaml /specs/openapi.yaml --fail-on ERR
```

[oasdiff](https://github.com/oasdiff/oasdiff) compares two OpenAPI files. `buf breaking` does the same for protobuf.

:::note case The enum that broke checkout
Baobab added the order status `partially_shipped`. It was "just an addition". A partner's Java client mapped statuses to an enum and threw an exception on every order list. Since then, new enum values are announced like breaking changes, and the documentation tells clients to expect values they do not know.
:::

:::interview Path or header versioning?
Pick the path for a public API with major versions: it is visible in every log line, trivially routable, and a partner can test it in a browser. Mention the purist objection, that a URL should identify the resource and not its representation, and why you accept it. Then move the discussion to what matters more: how rarely you increase the version, how you detect breaking changes, and how long old versions are supported.
:::

## Practice

:::exercise classify Safe to ship today?
These changes are waiting for review on `/v1`.
--item Add an optional `giftMessage` to the order request => Compatible :: Nobody has to send it.
--item Return `priceCents` as a string => Breaking :: Arithmetic and typed parsing fail.
--item Lower the maximum `limit` from 100 to 50 => Breaking :: Clients sending 100 now get errors or fewer rows.
--item Add `GET /v1/orders/{id}/invoice` => Compatible :: A new endpoint affects no existing call.
--item Make `phone` required when placing an order => Breaking :: Yesterday's valid orders are refused today.
--item Add `estimatedDelivery` to the order response => Compatible :: Tolerant readers ignore fields they do not know.
--item Change the default sort from name to newest => Breaking :: The shape is the same, but behaviour that clients see has changed.
--why Ask one question: could a client that worked yesterday fail today without changing its code?
:::

## Check yourself

:::quiz
? Why is a new enum value in a response risky?
- It makes the payload larger
- JSON does not support enums
+ Strictly typed clients may fail on a value they do not know
- It changes the URL
= Announce new values in advance and tell clients to handle unknown ones.
? You want to rename `qty` to `quantity`. What is the least painful route?
+ Return both for a while, then remove `qty` in a major version
- Release `/v2` tomorrow
- Rename it at night
- Return `quantity` to half of the clients
= Expand and contract: add the new one, migrate, then remove the old one.
? How should breaking changes be detected?
- By reading support tickets
- By the most senior developer
- By waiting a month
+ By comparing the contract with the main branch in CI
= A machine compares every field on every pull request and does not get tired.
:::
