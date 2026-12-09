# NORTHSTAR 5.0.5.4: threat model, personal Canvas access token

**Deliverable 3 of 15.** Scope: the personal-token mode added by owner decision D-5054-01 (IMPLEMENTATION-SPEC-5.0.5.4.md §1).

## 1. What is protected

| Asset | Why it matters |
|---|---|
| **The owner's Canvas personal access token** | A personal access token carries the owner's whole Canvas account authority. NORTHSTAR does not assume granular scopes exist, so the token must be treated as able to do anything the owner can do in Canvas, including submitting work, posting and messaging. |
| The credential encryption key (`NORTHSTAR_CREDENTIAL_KEY_G<n>`) | It opens the stored token. |
| The owner session (`northstar_owner` cookie) | It authorizes every Canvas route. |
| Academic data read from Canvas | Grades, submissions and course content are private. |

## 2. Trust boundaries

```
iPad Safari / PWA ──HTTPS──> northstar-505 Worker ──HTTPS──> the ONE configured Canvas host
  (token typed once)          (owner session check,          (Bearer token; GET-only allowlist)
                               decrypt, BFF)
                               │
                               └── D1: canvas_credentials (ciphertext only)
Worker secrets (key) ── never in D1, GitHub, the repository or the browser
```

## 3. Threats and mitigations

STRIDE categories in brackets. **Test** names the automated test that tries the attack. All tests use the simulated tenant and synthetic tokens.

| # | Threat | Mitigation | Test |
|---|---|---|---|
| T-01 | Token read from the database (backup, dashboard, SQL access) [I] | AES-256-GCM envelope; the key is a Worker secret that is never stored with the ciphertext | `personal-token.test.ts` "stores only an envelope"; Worker "saves the token encrypted in D1" |
| T-02 | Ciphertext altered or replaced [T] | GCM authentication tag verified on every open. Failure → state "unreadable"; nothing is sent | "altered envelope fails closed"; "fails authentication when … altered" |
| T-03 | Envelope copied to another account, or replayed for another host [T, E] | AAD = `canvas-personal-token|<account>|<host>` plus envelope version and key id | "copied to another account does not decrypt"; AAD tests in the crypto suite |
| T-04 | Token sent to an attacker-chosen host (SSRF) [I] | The institution address is normalized and must equal the configured `NORTHSTAR_CANVAS_ORIGIN`. http, ports, userinfo, IP literals and other hosts are refused before any request | "never sends the token to another host"; J113 |
| T-05 | Redirect or pagination link leads the token elsewhere [I] | `redirect: "manual"`, and a 3xx is refused. Next links are validated against the original endpoint and signed per account | adversarial "redirect … not followed", "pagination link … elsewhere" |
| T-06 | Configuration later changed to another Canvas host [I] | A stored record is bound to its host. If the host differs, the token is not decrypted or sent | "never sent to a newly configured host" |
| T-07 | Token leaks to the browser after entry [I] | Never returned by any endpoint. The status parser refuses token-like fields. The field is cleared on submit. No Web Storage or IndexedDB. The service worker never caches `/api/` | J111 full-browser sweep (DOM, URL, storage, IndexedDB, caches); "status parser refuses" |
| T-08 | Token in logs, audit, analytics or error reports [I] | Logs carry route, status and an outcome class only. Error messages are NORTHSTAR's own; Canvas bodies are never echoed | "leak sweep across the whole lifecycle"; adversarial "error bodies are never echoed"; Worker audit check |
| T-09 | Token in a URL or query [I] | Only a JSON POST body is accepted. Unknown query parameters are refused | adversarial "token in the URL is not accepted" |
| T-10 | Cross-site request saves or deletes a token (CSRF) [S, T] | Custom header, Origin and `Sec-Fetch-Site` checks. No CORS preflight is ever granted. The cookie is SameSite=Lax | "refuses requests that are not from the app"; adversarial CSRF and CORS tests; Worker "another site is refused" |
| T-11 | Stolen owner cookie installs an attacker's token, or replaces the owner's [S, E] | Saving needs a sign-in within the last 15 minutes. 10 saves per hour (D1) | Worker "needs a sign-in within the last 15 minutes"; "limited to 10 per hour" |
| T-12 | Brute force or credential stuffing through validation [D] | 5 failed validations per 15 minutes per account (BFF), 10 saves per hour (Worker), and the existing API limit | "repeated failures are rate-limited" |
| T-13 | Browser-supplied `Authorization` header forwarded [E] | The BFF builds upstream headers itself; client headers are never forwarded | adversarial "bearer header sent by the browser is never forwarded" |
| T-14 | Cross-account cursor replay [E] | Cursors are HMAC-signed and bound to the full account id. **Found and fixed in this phase:** the binding was truncated to 16 characters | adversarial "cursor signed for one account is rejected"; negative control run |
| T-15 | Token revoked in Canvas keeps being retried [D] | The first 401 erases the ciphertext and sets the state to "invalid". No further requests are made until a new token is saved | "revoked in Canvas is detected"; J114 |
| T-16 | Key loss or rotation [A] | Versioned key generations. The previous generation opens older envelopes, and they are re-encrypted on use. A missing key fails closed | rotation tests; "fails closed without its encryption key" |
| T-17 | Token given to an AI provider [I] | The AI modules never import the credential code. The token never reaches the browser state the AI context is built from. Prompts are scrubbed (Canvas-token pattern) | Worker "AI path cannot reach the Canvas credential"; ai-privacy tests |
| T-18 | Token in Git, GitHub Actions or screenshots [I] | Only synthetic tokens exist in code. The key is generated on the runner, masked and sent through stdin. The workflow never sees the token | deployment tests "token encryption key …", "No Canvas personal token ever passes through GitHub" |
| T-19 | Hostile profile response (huge, HTML, script in name, wrong id) [T, D] | 64 KB cap, read as a stream. JSON content type required. The id must be numeric. The name is stripped of control and angle-bracket characters | "rejects hostile profile answers" |
| T-20 | Write operations through the broad token [E] | The read path is unchanged: a 12-entry GET-only allowlist. Validation uses the already-allowlisted profile read | existing allowlist tests (`bff-security.test.ts`) |
| T-21 | The deploy workflow changes the production database unexpectedly [T] | A pending migration still stops deployment unless the owner names it AND it is additive-only | deployment "migration plan" tests |

## 4. Residual risks (accepted or owner-actionable)

- **R-1 Broad authority.** A personal token is not scoped. NORTHSTAR's code makes only GET requests on the allowlist, but anyone who obtains the decrypted token, for example by compromising the Worker runtime itself, has the owner's full Canvas authority. Mitigations: give the token an expiry date in Canvas, and delete it in Canvas when no longer needed.
- **R-2 No automatic revocation.** NORTHSTAR deletes its copy, but the token keeps working in Canvas until the owner deletes it there. The UI says so. Canvas's token-deletion API was not verified in this environment (Canvas documentation hosts are unreachable here), so it is not called. See KNOWN-LIMITATIONS-5.0.5.4.md L-3.
- **R-3 Browser password managers** may offer to save the field despite `autocomplete="off"`. The owner should decline.
- **R-4 Worker compromise** (malicious deployment) would expose the key and the ciphertext together. This is mitigated by GitHub environment approval for every deployment and by the qualification gate.
- **R-5** Local development and preview servers keep the credential in memory with a random key; it is lost on restart. This is intended.
