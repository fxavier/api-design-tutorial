import { b64url, sha256, utf8 } from './crypto.ts'

export const challengeFor = (verifier: string) => b64url(sha256(utf8(verifier)))

export type Attack = 'none' | 'intercept' | 'csrf'
export type FlowStep = { from: string; to: string; title: string; detail: string; status: 'ok' | 'attack' | 'blocked' | 'breach' }

export function runCodeFlow(o: { pkce: boolean; state: boolean; attack: Attack; verifier: string; stateValue: string }): { steps: FlowStep[]; outcome: 'success' | 'blocked' | 'breach'; summary: string } {
  const challenge = challengeFor(o.verifier)
  const s: FlowStep[] = []
  const add = (from: string, to: string, title: string, detail: string, status: FlowStep['status'] = 'ok') => s.push({ from, to, title, detail, status })
  const q = ['response_type=code', 'client_id=baobab-web', 'scope=orders:read', ...(o.state ? [`state=${o.stateValue.slice(0, 10)}…`] : []), ...(o.pkce ? [`code_challenge=${challenge.slice(0, 14)}…`, 'code_challenge_method=S256'] : [])]

  if (o.attack === 'csrf') {
    add('Attacker', 'Auth server', 'Attacker signs in with their own account', 'They stop before redeeming and keep their own code=ATTACKER_CODE.', 'attack')
    add('Attacker', 'Browser', 'Victim opens a crafted link', '/callback?code=ATTACKER_CODE — the victim never started a login.', 'attack')
    add('Browser', 'App', 'Callback reaches the app', 'GET /callback?code=ATTACKER_CODE')
    if (o.state) {
      add('App', 'Browser', 'App rejects the callback', 'No state value matches this browser session: 400.', 'blocked')
      return { steps: s, outcome: 'blocked', summary: 'The state value ties the callback to the browser that started the login, so the injected code is refused.' }
    }
    if (o.pkce) {
      add('App', 'Auth server', 'App tries to redeem the code', 'The code was issued for the attacker\'s code_challenge; this session has no matching verifier.')
      add('Auth server', 'App', 'invalid_grant', 'The verifier does not hash to the stored challenge.', 'blocked')
      return { steps: s, outcome: 'blocked', summary: 'PKCE also binds the code to the session that started the flow, so the exchange fails. RFC 9700 accepts PKCE as CSRF protection when the server supports it.' }
    }
    add('App', 'Auth server', 'App redeems the attacker\'s code', 'POST /token code=ATTACKER_CODE')
    add('Auth server', 'App', 'Tokens for the attacker\'s account', 'The victim is now signed in as the attacker and may save a card or address there.', 'breach')
    return { steps: s, outcome: 'breach', summary: 'Login CSRF: nothing linked the callback to the browser that started the flow.' }
  }

  add('App', 'Browser', 'Redirect to the authorization server', `302 /authorize?${q.join('&')}`)
  add('Browser', 'Auth server', 'User signs in and consents', 'The password goes only to the authorization server, never to the app.')
  add('Auth server', 'Browser', 'Redirect back with a one-time code', `302 /callback?code=SplxlOBe…${o.state ? '&state=…' : ''}`)
  if (o.attack === 'intercept') {
    add('Browser', 'Attacker', 'A malicious app captures the code', 'For example by registering the same custom URL scheme on the phone.', 'attack')
    add('Attacker', 'Auth server', 'Attacker redeems the code', `POST /token code=SplxlOBe… ${o.pkce ? 'code_verifier=??? (unknown)' : '(no proof required)'}`, 'attack')
    if (o.pkce) {
      add('Auth server', 'Attacker', 'invalid_grant', 'BASE64URL(SHA256(verifier)) does not equal the stored challenge.', 'blocked')
      return { steps: s, outcome: 'blocked', summary: 'A stolen code is useless without the verifier, which never left the legitimate app.' }
    }
    add('Auth server', 'Attacker', 'Access token issued', 'The attacker can now call the API as the user.', 'breach')
    return { steps: s, outcome: 'breach', summary: 'A public client without PKCE cannot prove it started the flow.' }
  }
  add('Browser', 'App', 'Callback', o.state ? 'The app compares state with the value stored in the session.' : 'No state to compare.')
  add('App', 'Auth server', 'Exchange the code for tokens', `POST /token grant_type=authorization_code code=SplxlOBe…${o.pkce ? ` code_verifier=${o.verifier.slice(0, 14)}…` : ''}`)
  add('Auth server', 'App', 'Tokens', '{"access_token":"…","token_type":"Bearer","expires_in":900,"refresh_token":"…"}')
  add('App', 'API', 'Call the API', 'GET /v1/orders  Authorization: Bearer …')
  return { steps: s, outcome: 'success', summary: 'The user is signed in and the app holds a short-lived, scoped token.' }
}

/** Refresh token rotation with reuse detection (RFC 9700, section 4.14). */
export type Family = { current: number; revoked: boolean; log: string[] }
export const newFamily = (): Family => ({ current: 1, revoked: false, log: ['Login: issued refresh token RT1'] })
export function spendRefresh(f: Family, rt: number, who: string): Family {
  if (f.revoked) return { ...f, log: [...f.log, `${who} sent RT${rt}: rejected, the family is revoked. Sign in again.`] }
  if (rt === f.current) return { current: rt + 1, revoked: false, log: [...f.log, `${who} sent RT${rt}: accepted, issued RT${rt + 1}`] }
  return { ...f, revoked: true, log: [...f.log, `${who} sent RT${rt}, already used: reuse detected, whole family revoked`] }
}
