# NORTHSTAR 5.0.5.4: security testing report

**Deliverable 10 of 15 (WP-12).**

**Scope.** Every test here runs against the **simulated Canvas tenant** with **synthetic tokens**:
- the fixture token is `SIMULATED~northstar-synthetic-personal-token-0001`;
- the fixture issues others on demand.

No real Canvas account, real token or real key was used. A passing simulated test does not prove a real Canvas connection (KNOWN-LIMITATIONS-5.0.5.4.md).

## 1. Suites

| Suite | File | Tests | Runs in |
|---|---|---|---|
| Personal-token BFF | `apps/web/server/bff/personal-token.test.ts` | 28 | `npm test` (web), qualify.sh, GitHub qualification |
| Adversarial BFF | `apps/web/server/bff/personal-token-adversarial.test.ts` | 11 | same |
| Synthetic-token guard | `apps/web/scripts/synthetic-token.test.mjs` | 1 | same |
| Worker personal-token | `apps/worker/test/personal-token.test.ts` | 12 | Worker `npm test` (Miniflare with local D1) |
| Deployment guard, migration plan, key step | `apps/worker/test/deployment.test.ts` | 26 (token and migration suites new or replaced) | same |
| Browser journeys | `apps/web/e2e/personal-token.pw.mjs` | 6 (J111–J116) | Playwright project `personal-token` (BFF in token mode on port 4174) |
| Existing security suites | `bff-security.test.ts`, `ai-privacy.test.ts`, Worker `worker.test.ts` | unchanged, all pass | same |

Totals for the 5.0.5.4 code, run locally on 2026-12-08:
- web Vitest: **540 passed**;
- Worker Vitest: **94 passed**;
- Playwright: all journeys pass in the default, CSP-enforced and O-2 builds (§4).

## 2. Attacks tried, by category of the directive

| Directive category | Test(s) | Result |
|---|---|---|
| Token never in browser storage, URL, DOM or state after submit | J111 (sweeps IndexedDB stores, local and session storage, Cache Storage, DOM, URL, field value); "status parser refuses a status that carries a token-like field" | Pass |
| Unauthorized credential retrieval | No GET on `/credential` (405); status never returns a token or envelope; leak sweep | Pass |
| Cross-account access | "envelope copied to another account does not decrypt"; "cursor signed for one account is rejected for another"; Worker "another browser of the same owner uses the one stored credential" | Pass (**defect found and fixed**: cursor binding truncation, §3) |
| Authorization bypass | "without a signed-in NORTHSTAR account nothing is saved or read"; Worker "refuses without an owner session"; "refuses everything while the authorization gate is closed" | Pass |
| Reauthentication | Worker "saving or replacing a token needs a sign-in within the last 15 minutes; reading does not" | Pass |
| CSRF / CORS | "refuses requests that are not from the app itself"; adversarial CSRF on disconnect; "no CORS"; Worker "a token save from another site is refused" | Pass |
| SSRF / host forwarding | "never sends the token to another host"; "never sent to a newly configured host"; adversarial pagination-link and redirect tests; J113 | Pass |
| Header injection / forwarding | adversarial "a bearer header sent by the browser is never forwarded" | Pass |
| Token in URL or query | adversarial "a token in the URL is not accepted anywhere" | Pass |
| Tampering and replay of ciphertext | "fails authentication when the ciphertext, tag, nonce, key id or associated data are altered"; "an altered envelope fails closed"; forged-active-without-envelope | Pass |
| Key handling and rotation | rotation tests; "fails closed without its encryption key"; "sealed under another key is unreadable"; Worker "only the BFF wiring reads the credential keys" | Pass |
| Revoked or expired token | "revoked in Canvas is detected …: ciphertext erased, state invalid, no retry"; J114 | Pass |
| Brute force / rate limiting | "repeated failures are rate-limited" (5 per 15 min); Worker "limited to 10 per hour, durably" | Pass |
| Hostile upstream content | "rejects hostile profile answers" (oversize, HTML, script in name, non-numeric id); "error bodies are never echoed" | Pass |
| Logging and error leakage | "no response, status, log or stored record ever contains the token"; "the log redactor removes the secret part of a Canvas-shaped token" | Pass |
| Concurrency | "concurrent saves leave one consistent, decryptable credential" | Pass |
| Mode separation | "the OAuth handler ignores personal-token routes"; "no OAuth flow … in token mode" | Pass |
| AI isolation ($0 policy) | Worker "the AI modules import nothing that holds, opens or stores the token or its key"; `ai-privacy.test.ts` Canvas-token scrubbing | Pass |
| Deployment safety | deployment tests: Stage A requires empty token variables; Stage D token mode requires an empty client id and a valid generation; migration plan refuses unapproved, mismatched or non-additive migrations; key step masks and pipes the key | Pass |
| Committed secrets | `synthetic-token.test.mjs` (fixture tokens start with `SIMULATED~`); diff scanned for Canvas-shaped tokens before each commit (none) | Pass |

## 3. Negative controls

A test that cannot fail proves nothing, so the key tests were run against deliberately broken code.

| Control | How | Result |
|---|---|---|
| Cursor binding | Restored `("acct-" + accountId).slice(0, 16)` | "cursor … rejected for another" **failed** (replay accepted). Fix restored |
| Re-probe after failed sync | J114 before the `probeRef` fix | **Failed** (stale "Connected" state) |
| Key rotation same secret | A test expecting G1 = G2 to be accepted | Failed against the correct code, which refuses it; the test expectation was corrected to the stricter behaviour |

## 4. Local qualification

`apps/web/scripts/qualify.sh` ran on the committed tree of the release candidate. Result: **ALL STEPS PASSED** for commit `a3fc079` (evidence/QUALIFICATION-5.0.5.4-a3fc079.md).

The steps are:
- preconditions: Node 22, clean tree;
- install from the lockfile;
- typecheck;
- architecture and scope guard;
- version consistency;
- tooling self-test;
- production dependency audit;
- domain tests (Vitest);
- production build;
- bundle budget;
- Playwright journeys;
- Worker: install, typecheck, audit, migrations on an empty local D1 (including 0003), dry-run bundle, tests, browser journeys;
- the full journeys again with the CSP enforced, and with the O-2 gate closed;
- the tree still clean at the end.

## 5. Not covered

- **Real Canvas behaviour.** Validation, 401 on revocation, pagination and rate-limit headers are tested only against the simulated tenant.
- **Cloudflare runtime specifics** beyond Miniflare: secret binding, D1 latency and limits.
- A third-party penetration test.
- See KNOWN-LIMITATIONS-5.0.5.4.md.
