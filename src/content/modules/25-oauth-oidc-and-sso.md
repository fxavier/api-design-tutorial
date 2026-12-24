---
title: OAuth 2, OpenID Connect and SSO
part: 5
slides: 28, 30, 36
minutes: 15
summary: OAuth delegates access. OpenID Connect adds identity. Single sign-on is what people experience when both work.
---
## Three things with similar names

| | Answers | Gives you |
|---|---|---|
| OAuth 2 | May this app access that API for the user? | An access token |
| [[OpenID Connect]] | Who is the user? | An ID token |
| [[SAML]] | Who is the user? (enterprise, XML) | A signed assertion |

:::note slide "OAuth2: for consumer apps, Login with Google"
"Log in with Google" is OpenID Connect, a layer on top of OAuth 2. The difference is practical: an access token is meant for the API and says nothing reliable to your app about who signed in. Use the **ID token** for login, and never accept an access token as proof of identity. For enterprise SSO, choose OIDC for new integrations and support SAML where customers require it.
:::

## Authorization code with PKCE

This is the flow to use for web, mobile and single-page apps. The implicit and password grants are obsolete: [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700), the security best current practice, advises against them, and [OAuth 2.1](https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/) removes them. OAuth 2.1 is still a draft (December 2026), but you can follow it today.

:::seq Login with PKCE
App > App: Create a random `code_verifier`
Browser > Auth server: `/authorize` with `code_challenge` and `state`
Auth server > Browser: Sign in and consent
Browser < Auth server: Redirect with a one-time `code`
Browser > App: `/callback?code=...&state=...`
App > Auth server: `code` and `code_verifier`
App < Auth server: Access, refresh and ID tokens
:::

The password goes only to the authorization server. The code is useless without the verifier, which never left the app. Attack it yourself:

:::widget oauth
:::

## Checks that people skip

- Compare `redirect_uri` by exact match. A wildcard turns any open redirect into a token leak.
- In the ID token, verify `iss`, `aud` (your client id), `exp`, `nonce` and the signature.
- Identify users by `iss` plus `sub`. Email addresses change and are reassigned.
- Link accounts by email only if the provider says `email_verified` and you trust that provider.

## Other grants

| Situation | Grant |
|---|---|
| Your nightly job calls the catalogue API | Client credentials |
| A TV without a keyboard | [Device authorization](https://www.rfc-editor.org/rfc/rfc8628) |
| Service A calls B on behalf of the user | [Token exchange](https://www.rfc-editor.org/rfc/rfc8693) |

## Single sign-on

One login at the identity provider opens a session there. When the user visits a second app, it redirects to the provider, which sees the session and returns at once without asking for a password. Each app still has its own session, which is why single **logout** is much harder than single sign-on.

:::note case Keycloak at Baobab
Shop, back office and courier app are three clients in one realm. Staff log in through their company's identity provider, brokered by Keycloak, so the apps speak only OIDC. When a customer company needed SAML, only Keycloak's configuration changed.
:::

:::interview Why do you need PKCE if you already have a client secret?
They protect against different things. The secret authenticates the client at the token endpoint. PKCE proves that the party redeeming the code is the one that started this flow, which also stops an attacker from injecting a stolen code into a legitimate client's session. Public clients cannot keep a secret at all, so PKCE is their only protection. RFC 9700 requires it for public clients and recommends it for confidential ones.
:::

## Practice

:::exercise order Run the authorization code flow
Put the steps in order.
--step The app creates a `code_verifier` and derives the `code_challenge`
--step The browser is redirected to `/authorize` with the challenge and `state`
--step The user signs in and consents at the authorization server
--step The browser returns to the callback with `code` and `state`
--step The app checks that `state` matches the session
--step The app sends `code` and `code_verifier` to `/token`
--step The app validates the ID token and creates its own session
--why The challenge goes out first and the verifier last, so nobody who sees only the middle can finish the flow.
:::

:::exercise write Write the authorization request
Write the URL that starts login for client `baobab-web` at `https://auth.baobab.example/authorize`: code flow, scopes `openid` and `orders:read`, callback `https://shop.baobab.example/callback`, PKCE with SHA-256. Use `xyz` as state and `E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM` as challenge. Line breaks are fine.
--start http
https://auth.baobab.example/authorize
  ?response_type=token
  &client_id=baobab-web
--check Uses the code flow :: /[?&]response_type=code(?=\s|&|$)/
--check Names the client :: /[?&]client_id=baobab-web(?=\s|&|$)/
--check Has the exact callback :: /[?&]redirect_uri=(https:\/\/shop\.baobab\.example\/callback|https%3A%2F%2Fshop\.baobab\.example%2Fcallback)(?=\s|&|$)/i
--check Asks for `openid` and `orders:read` :: /[?&]scope=(openid(%20|\+)orders(:|%3A)read|orders(:|%3A)read(%20|\+)openid)(?=\s|&|$)/i
--check Carries `state` :: /[?&]state=xyz(?=\s|&|$)/
--check Carries the challenge :: /[?&]code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM(?=\s|&|$)/
--check States the method :: /[?&]code_challenge_method=S256(?=\s|&|$)/
--hint A space inside a query value is written `%20` or `+`.
--solution
https://auth.baobab.example/authorize
  ?response_type=code
  &client_id=baobab-web
  &redirect_uri=https%3A%2F%2Fshop.baobab.example%2Fcallback
  &scope=openid%20orders%3Aread
  &state=xyz
  &code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM
  &code_challenge_method=S256
--why `openid` is what turns plain OAuth into a login: without it you get no ID token.
:::

## Check yourself

:::quiz
? Your app needs to know who signed in. Which token do you read?
- The access token
- The refresh token
+ The ID token
- The authorization code
= It is issued to your client (`aud`) for exactly this purpose. The access token is addressed to the API.
? A malicious app captures the authorization code. What stops it when PKCE is used?
- The code is encrypted
+ It does not have the `code_verifier`
- The user must type the password again
- The code contains the user's IP address
= The server compares the hash of the verifier with the challenge from the start of the flow.
? How should you identify a user coming from an identity provider?
- By email
- By display name
- By IP address
+ By `iss` and `sub` together
= `sub` is stable and unique within one issuer. Email addresses can change owner.
:::
