---
title: HTTPS and TLS
part: 2
slides: 11
minutes: 11
summary: TLS gives you encryption, integrity and proof of who the server is. It does not decide who the client is, unless you ask it to.
---
## Three guarantees

- **Encryption.** People on the path cannot read the traffic.
- **Integrity.** They cannot change it unnoticed.
- **Server authentication.** A certificate proves you reached `api.baobab.example` and not an impostor.

:::note slide "Authentication" in the list of benefits
It means the **server** proves its identity. The user is still anonymous. Logging users in is the job of [Part 5](#/m/authentication-basics), and TLS only makes it safe to send their credentials.
:::

## The TLS 1.3 handshake

:::seq One round trip, then data
Client > Server: `ClientHello`: versions, ciphers, key share
Client < Server: `ServerHello`: key share
Client < Server: Certificate and signature, encrypted
Client > Client: Check name, dates and chain of trust
Client > Server: `Finished`, then the HTTP request
Client < Server: Encrypted response
:::

Both sides derive session keys from the exchanged key shares, and those keys never cross the wire. Because the shares are thrown away afterwards, stealing the server's private key next year does not decrypt today's traffic. That property is [[forward secrecy]].

## What an observer still sees

IP addresses, traffic volume and timing. Usually the host name as well, through DNS and the [[SNI]] field, unless Encrypted Client Hello is in use. Never the path, headers or body.

:::note warn A URL is not a safe place for secrets
TLS hides the path in transit, but servers, proxies, browser history and analytics all record URLs. A token in `?token=` is encrypted on the wire and readable in five log files.
:::

## Settings for an API

```http Tell browsers to never use plain HTTP
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

- Accept TLS 1.2 and 1.3 only. Older versions were formally deprecated by [RFC 8996](https://www.rfc-editor.org/rfc/rfc8996).
- Automate certificate renewal. Certificate lifetimes keep shrinking, and manual renewal is how APIs go down on a Sunday.
- For an API host, do not redirect HTTP to HTTPS. The first request has already sent its token in the clear, and the redirect hides the bug. Refuse it.
- Between services, consider [[mTLS]]: both sides present certificates, so each service proves who it is.

```java Quarkus: verify the partner, present our certificate
@RegisterRestClient(configKey = "carrier-api")
public interface CarrierClient {
    @POST @Path("/shipments")
    Shipment book(ShipmentRequest request);
}
// application.properties
// quarkus.tls.carrier.trust-store.pem.certs=carrier-ca.pem
// quarkus.tls.carrier.key-store.pem.0.cert=baobab.pem
// quarkus.tls.carrier.key-store.pem.0.key=baobab.key
// quarkus.rest-client.carrier-api.tls-configuration-name=carrier
```

:::interview When would you use mTLS instead of tokens?
They answer different questions. mTLS identifies the machine at the connection level, which suits service-to-service traffic and regulated partner integrations. Tokens carry a user, scopes and an expiry, and they survive passing through a gateway. A strong setup combines them: mTLS on the channel and a token bound to the client certificate ([RFC 8705](https://www.rfc-editor.org/rfc/rfc8705)), so a stolen token is useless elsewhere. The cost of mTLS is certificate operations.
:::

## Practice

:::exercise classify Does TLS protect against this?
Baobab uses TLS 1.3 everywhere. Sort these risks.
--item Someone on the café Wi-Fi reads order details => TLS protects :: The traffic is encrypted between client and server.
--item A proxy on the path changes the delivery address => TLS protects :: Integrity checks make altered records fail.
--item A customer changes the order id in the URL to read another order => TLS does not help :: The attacker is a legitimate client. That is an authorization bug.
--item A token leaks through server logs => TLS does not help :: Logs are written after decryption.
--item An impostor server answers for `api.baobab.example` => TLS protects :: It has no valid certificate for the name.
--item A malicious review contains a script => TLS does not help :: TLS delivers the attack safely and intact.
--why TLS protects the pipe. What comes out of either end is your responsibility.
:::

## Check yourself

:::quiz
? Can someone on the network see that a shopper requested `/v1/orders/ord_1001`?
- Yes, paths are always visible
+ No, only the host may be visible
- Only when the response is large
- Only over HTTP/1.1
= The path is inside the encrypted request. The host can leak through DNS or SNI.
? Why should an API refuse plain HTTP rather than redirect it?
- Redirects are slower
- Browsers forbid redirects
+ The first request already exposed its credentials
- TLS cannot be used after a redirect
= The token crossed the network in the clear, and a silent redirect means nobody notices.
? What does forward secrecy protect?
- Passwords in the database
- Tokens in local storage
- Traffic sent by future clients
+ Recorded traffic, if the private key leaks later
= Session keys come from temporary key shares that are discarded, not from the certificate's private key.
:::
