---
title: Authentication basics
part: 5
slides: 22, 23, 24, 25, 26, 27
minutes: 12
summary: Authentication answers one question, "who are you?". Start with the options, from passwords in a header to passkeys, and know what each one leaves exposed.
---
## Who, then what

:::flow
Login request | The caller presents proof
Identity confirmed | Authentication: who are you?
Permission checked | Authorization: may you do this?
:::

The two get mixed up because HTTP's names do not help: `401 Unauthorized` means **not authenticated**, and `403 Forbidden` means not authorised.

## Basic authentication

```http The credentials, barely disguised
GET /internal/reports HTTP/1.1
Host: tools.baobab.example
Authorization: Basic YW5hOnMzY3JldA==
```

That is base64 of `ana:s3cret`. Base64 is an encoding, not encryption: anyone who sees it can reverse it. [RFC 7617](https://www.rfc-editor.org/rfc/rfc7617) only considers it over TLS.

:::note slide "Base64 (username + password)"
There is a colon between them: `base64(username ":" password)`. Forgetting it is the usual reason a hand-written client gets 401.
:::

Even over TLS, Basic sends the real password with **every** request, never expires, and carries no scope. Use it for internal tools at most, or where a standard requires it, such as OAuth client authentication at a token endpoint.

## Bearer tokens

:::seq Exchange the password once, then use a token
App > Auth server: Sign in, once
App < Auth server: Access token, valid 15 minutes
App > API: `Authorization: Bearer <token>`
API > API: Check signature, expiry, audience
App < API: `200 OK`
:::

"Bearer" means that whoever holds it can use it, like cash. So keep tokens short-lived, out of URLs and logs, and always inside TLS. For high-value APIs, bind the token to a key the client holds, with [DPoP](https://www.rfc-editor.org/rfc/rfc9449) or mTLS, so a stolen copy is useless.

## API keys

An API key identifies an **application**, not a person. It suits server-to-server partners and metering. Treat it like a password:

- Show it once, and store only a hash.
- Use a recognisable prefix such as `bbk_live_`, so secret scanners can find leaked ones.
- Allow two active keys per client, so rotation needs no downtime.
- Give each key scopes and, where possible, an IP allowlist.

## Which one?

| Caller | Use |
|---|---|
| A person in your web app | Session cookie, or [OIDC login](#/m/oauth-oidc-and-sso) |
| A person in your mobile app | OAuth authorization code with PKCE |
| A partner acting for its users | OAuth, with scopes and consent |
| A partner's server, for itself | OAuth client credentials, or an API key |
| Your own services | mTLS or workload identity |

## If you store passwords

Hash with Argon2id, or bcrypt where that is unavailable, using current [OWASP parameters](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Limit attempts per account and per network. Reject passwords known from breaches. Offer passkeys, which cannot be phished because they are bound to the site's origin. Better still, let an identity provider such as Keycloak do all of this.

:::interview Session cookies or JWTs for a web application?
For a browser app on your own domain, a session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`) is simpler and can be revoked at once. JWTs help when several services must verify a caller without a shared session store. A common combination is the backend for frontend: a cookie between browser and BFF, tokens between BFF and APIs, and no token in JavaScript at all.
:::

## Practice

:::exercise write Build a Basic header, then replace it
An old script calls the reports API as user `reports` with password `kettle`. Write its request to `GET /internal/reports` on `tools.baobab.example` with Basic authentication. Then, after a line containing only `---`, write the same request with bearer token `bbk_live_7Qx2`.
--start http
GET /internal/reports?user=reports&password=kettle HTTP/1.1
Host: tools.baobab.example
--check The Basic value encodes `reports:kettle` :: /^Authorization:\s*Basic cmVwb3J0czprZXR0bGU=\s*$/mi
--check A separator line follows :: /^---\s*$/m
--check The second request uses the bearer token :: /---[\s\S]*^Authorization:\s*Bearer bbk_live_7Qx2\s*$/mi
--check Both are `GET /internal/reports` :: /^GET \/internal\/reports HTTP\/1\.1[\s\S]*---[\s\S]*^GET \/internal\/reports HTTP\/1\.1/m
--forbid No password in a URL :: /\?\S*password=/i
--hint In a browser console, `btoa('reports:kettle')` gives the value.
--solution
GET /internal/reports HTTP/1.1
Host: tools.baobab.example
Authorization: Basic cmVwb3J0czprZXR0bGU=
---
GET /internal/reports HTTP/1.1
Host: tools.baobab.example
Authorization: Bearer bbk_live_7Qx2
--why The second version can be revoked, scoped and rotated without touching anyone's password.
:::

## Check yourself

:::quiz
? What does base64 add to the security of Basic authentication?
+ Nothing
- It encrypts the password
- It makes the password expire
- It hides the user name only
= It is a reversible encoding for safe transport of characters. TLS provides the confidentiality.
? What does "bearer" mean in "bearer token"?
- It contains the user's role
- It is signed by the server
+ Whoever holds it can use it
- It works only once
= No further proof is asked for, which is why theft matters and lifetimes should be short.
? Which status means "I know who you are, and you may not do this"?
- 401
- 400
- 407
+ 403
= 401 asks the caller to authenticate. With 403, authenticating again will not help.
:::
