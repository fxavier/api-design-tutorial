---
title: JWTs and refresh tokens
part: 5
slides: 28, 29
minutes: 14
summary: A JWT lets any service verify a caller without asking anyone. That independence is also its weakness, since you cannot easily take one back.
---
## Three parts

`header.payload.signature`, each base64url-encoded. The signature makes it tamper-evident. It does **not** make it secret.

```json A good access token payload
{
  "iss": "https://auth.baobab.example",
  "aud": "https://api.baobab.example",
  "sub": "usr_ana",
  "scope": "orders:read orders:write",
  "iat": 1798135200,
  "exp": 1798136100,
  "jti": "b1f7c2"
}
```

:::note slide `"exp": "2025-09-10"` is not a valid expiry
[RFC 7519](https://www.rfc-editor.org/rfc/rfc7519) defines `exp` as a NumericDate: seconds since 1970, as a number. A text date is rejected by a correct library, and a careless one may ignore it, leaving you with a token that never expires. Select "exp written as a date" below to see it. The standard name for the user is `sub`, not `user_id`.
:::

:::widget jwt
:::

## Verify all of it

1. Accept only the algorithms you configured. Never trust the token's own `alg`.
2. Check the signature with the issuer's key, chosen by `kid` from its [[JWKS]] document.
3. Check `exp` (and `nbf`), allowing a few seconds of clock difference.
4. Check `iss` and `aud`. Without `aud`, a token issued for another API works on yours.
5. Only then read the claims.

[RFC 8725](https://www.rfc-editor.org/rfc/rfc8725) lists the known attacks. Between services, prefer asymmetric signatures (ES256, EdDSA or RS256): with HS256, every service that can verify a token can also create one.

```java Spring Boot resource server
@Bean
SecurityFilterChain api(HttpSecurity http) throws Exception {
    return http
        .authorizeHttpRequests(a -> a
            .requestMatchers(HttpMethod.GET, "/v1/products/**").permitAll()
            .requestMatchers(HttpMethod.GET, "/v1/orders/**").hasAuthority("SCOPE_orders:read")
            .anyRequest().authenticated())
        .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .csrf(c -> c.disable()) // safe only because no cookie authenticates this API
        .build();
}
```
```properties + application.properties
spring.security.oauth2.resourceserver.jwt.issuer-uri=https://auth.baobab.example
spring.security.oauth2.resourceserver.jwt.audiences=https://api.baobab.example
```
```properties + Quarkus
quarkus.oidc.auth-server-url=https://auth.baobab.example/realms/baobab
quarkus.oidc.application-type=service
quarkus.oidc.token.audience=https://api.baobab.example
```

## Access and refresh tokens

| | Access token | Refresh token |
|---|---|---|
| Lives | 5 to 60 minutes | Days or weeks |
| Sent to | The API, on every call | Only the authorization server |
| If stolen | Damage until it expires | New access tokens until revoked |

Short access tokens limit the damage of theft, and refresh tokens spare people from logging in again. With **rotation**, each refresh returns a new refresh token and retires the old one, so using an old one reveals a theft:

:::widget refresh
:::

:::note slide "Refresh tokens should generally be stored server-side"
Right for web apps: keep them in your backend, and give the browser only an `HttpOnly` session cookie. A mobile app has no server side of its own, so it uses the platform's secure storage (Keychain or Keystore). What to avoid is `localStorage`, where any injected script can read them.
:::

## "Stateless" has a price

You cannot un-issue a JWT. If an account is closed at 10:00, its token works until it expires. Options, by cost: accept a 5-minute window, keep a small denylist of `jti` values until they expire, or use opaque tokens with [introspection](https://www.rfc-editor.org/rfc/rfc7662) for sensitive operations.

:::interview How do you log a user out everywhere when you use JWTs?
Be honest that a self-contained token cannot be recalled. Revoke the refresh token family, so no new access tokens are issued. Keep access tokens at about five minutes, so the rest expire quickly. For actions such as payouts, check a session or "tokens valid from" timestamp for the user on each call. That brings state back, but only where it is worth a lookup.
:::

## Practice

:::exercise write Fix a dangerous payload
This access token payload was found in a legacy service. Rewrite it with standard claims for user `usr_ana`: issuer `https://auth.baobab.example`, audience `https://api.baobab.example`, scope `orders:read`, issued at `1798135200` and valid for 15 minutes.
--start json
{
  "user_id": "usr_ana",
  "password": "s3cret",
  "exp": "2026-12-25"
}
--check The user is in `sub` :: /"sub"\s*:\s*"usr_ana"/
--check `iss` is the auth server :: /"iss"\s*:\s*"https:\/\/auth\.baobab\.example"/
--check `aud` is the API :: /"aud"\s*:\s*(\[\s*)?"https:\/\/api\.baobab\.example"/
--check `iat` is numeric :: /"iat"\s*:\s*1798135200\b/
--check `exp` is 15 minutes later :: /"exp"\s*:\s*1798136100\b/
--check The scope is there :: /"scope"\s*:\s*"orders:read"/
--forbid No secrets inside :: /password|s3cret/i
--hint 15 minutes are 900 seconds.
--solution
{
  "iss": "https://auth.baobab.example",
  "aud": "https://api.baobab.example",
  "sub": "usr_ana",
  "scope": "orders:read",
  "iat": 1798135200,
  "exp": 1798136100
}
--why Anyone can decode a payload. Assume that everything in it is public.
:::

## Check yourself

:::quiz
? Someone edits the payload of a signed JWT to say `"role": "admin"`. What happens?
- The token becomes an admin token
+ The signature no longer matches, so it is rejected
- The payload is re-signed automatically
- Nothing, because payloads are encrypted
= Without the key, no valid signature can be made for the changed content.
? Why check `aud`?
- To know the user's language
- To choose the signing key
+ So a token issued for another API is not accepted by yours
- To shorten the token
= The signature may be perfectly valid, from the same issuer, and still not be meant for you.
? With rotation, an already used refresh token is presented again. What should the server do?
- Issue a new pair
- Ignore the request silently
- Extend the token's lifetime
+ Revoke the whole token family
= Either the app or a thief holds a stale copy. The server cannot tell which, so it stops both.
:::
