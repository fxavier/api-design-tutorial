---
title: CORS, CSRF and XSS
part: 7
slides: 40
minutes: 15
summary: Three acronyms that get mixed up daily. One is a permission, the other two are attacks, and each needs a different answer.
---
## Keep them apart

| | What it is | Who is protected | Your job |
|---|---|---|---|
| [[CORS]] | A way to **relax** the browser's same-origin policy | Users, inside browsers | Allow only the origins you know |
| [[CSRF]] | Another site makes the browser send a request with your user's cookie | Users with cookie sessions | SameSite, tokens, Origin check |
| [[XSS]] | Attacker's script runs **on your page** | Everyone who opens the page | Encode output, CSP |

:::note slide CORS in a list of "techniques to protect your APIs"
CORS does not protect an API. The protection is the browser's **same-origin policy**, and CORS is how you open exceptions to it. `curl`, scripts and servers ignore it completely. A strict CORS configuration never replaces authentication.
:::

## CORS

For anything beyond a simple request, the browser first asks with `OPTIONS`:

:::seq A preflight
Page on shop.baobab.example > Browser: `fetch(..., { method: 'DELETE' })`
Browser > API: `OPTIONS`, `Origin`, `Access-Control-Request-Method: DELETE`
Browser < API: `Access-Control-Allow-Origin`, `-Methods`, `-Max-Age`
Browser > API: `DELETE /v1/wishlist/7`
Browser < API: `204`
:::

:::widget cors
:::

- Compare the `Origin` with an exact list. Reflecting whatever arrives, with credentials allowed, gives every website access to your users' data.
- Never match with "ends with `baobab.example`": `evilbaobab.example` would pass.
- When the header varies by origin, send `Vary: Origin`, or a shared cache will mix them up.

## CSRF

The browser attaches cookies by itself, whichever site caused the request. If your API authenticates by cookie, another site can act as your user.

:::widget csrf
:::

Defences, together: `SameSite=Lax` or `Strict` on the cookie, an `Origin` or `Sec-Fetch-Site` check on every state-changing request, and a CSRF token when you must support cross-site cookies. And `GET` must never change state. APIs that authenticate **only** through the `Authorization` header are not exposed, because the browser never adds it by itself.

## XSS

If an attacker's script runs on your page, it acts as your user. It defeats CSRF tokens and reads anything JavaScript can read, including tokens in `localStorage`.

:::widget xss
:::

1. **Encode on output**, for the place where the text goes. React and most template engines do it for you, until someone uses `dangerouslySetInnerHTML`.
2. If you must accept HTML, clean it with a maintained sanitiser such as DOMPurify.
3. Add a [[CSP]] as a second line of defence.
4. Keep session cookies `HttpOnly`.

An API can help: answer with `Content-Type: application/json` and `X-Content-Type-Options: nosniff`, so a browser never interprets your JSON as a page.

```http Response headers for a browser-facing app
Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Set-Cookie: __Host-session=...; Path=/; Secure; HttpOnly; SameSite=Lax
```

:::interview The frontend gets a CORS error. A colleague suggests `Access-Control-Allow-Origin: *`. Your reply?
First look at the real failure: a 500 or a gateway error without CORS headers also shows up as a "CORS error" in the console. If the policy is truly missing, add the exact origin from configuration for each environment. `*` is fine for public, unauthenticated data and does not work with cookies at all. The dangerous version is reflecting the Origin header with credentials allowed, because it looks like a fix and opens the API to every site.
:::

## Practice

:::exercise write Answer a preflight
The browser asks whether `https://shop.baobab.example` may send `PATCH` with JSON and cookies. Write the response, cached by the browser for 10 minutes.
--start http
HTTP/1.1 200 OK
Access-Control-Allow-Origin: *
--check The status is 204, or 200 :: /^HTTP\/1\.1 20[04]\b/m
--check Allows exactly that origin :: /^Access-Control-Allow-Origin:\s*https:\/\/shop\.baobab\.example\s*$/mi
--check Allows `PATCH` :: /^Access-Control-Allow-Methods:.*\bPATCH\b/mi
--check Allows `Content-Type` :: /^Access-Control-Allow-Headers:.*\bcontent-type\b/mi
--check Allows credentials :: /^Access-Control-Allow-Credentials:\s*true\s*$/mi
--check Cached for 600 seconds :: /^Access-Control-Max-Age:\s*600\s*$/mi
--check Varies by origin :: /^Vary:.*\bOrigin\b/mi
--hint JSON is not a "simple" content type, so its header must be allowed by name.
--solution
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: https://shop.baobab.example
Access-Control-Allow-Methods: GET, POST, PATCH, DELETE
Access-Control-Allow-Headers: Content-Type
Access-Control-Allow-Credentials: true
Access-Control-Max-Age: 600
Vary: Origin
--why With credentials, a wildcard is refused by the browser, and the origin must be named.
:::

:::exercise classify Attack or permission?
What is each developer looking at?
--item A review containing `<script>` runs when others open the product => XSS :: Foreign code runs in your page's origin.
--item The console says "blocked by CORS policy" for `app.partner.example` => CORS configuration :: The origin was not allowed. Nobody is attacking.
--item Opening a gift-card site changes the user's delivery address at Baobab => CSRF :: Another site used the user's cookie.
--item A script on the page reads a token from `localStorage` => XSS :: Only code running in your origin can do that.
--item A hidden form on another site posts to `/account/address` => CSRF :: The browser adds the cookie by itself.
--why Ask where the code runs. On your page, it is XSS. On another site with your cookie, CSRF. If the browser only refuses to show a response, CORS.
:::

## Check yourself

:::quiz
? Does a strict CORS policy stop an attacker using `curl`?
- Yes
- Only for POST requests
+ No, only browsers enforce it
- Only with HTTP/2
= CORS is a rule browsers follow to protect their users. Servers must authenticate every caller.
? Your API uses only bearer tokens in the `Authorization` header. How exposed is it to CSRF?
+ It is not, browsers never add that header by themselves
- Fully exposed
- Exposed on GET requests
- Exposed when CORS is off
= CSRF depends on credentials the browser attaches automatically, such as cookies.
? Which is the primary defence against XSS?
- HttpOnly cookies
- A firewall
- CORS
+ Encoding output for its context
= The others limit the damage. Encoding stops input from becoming code.
:::
