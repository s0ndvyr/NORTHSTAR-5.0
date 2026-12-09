# Defect 5.0.5.6: personal-token validation required the Canvas profile

**Found:** 2026-12-09, on production 5.0.5.5 (commit `953484d`), during the owner's first real connection.

**Fixed in:** application version **5.0.5.6**. 5.0.5.5 stays frozen and unchanged.

## 1. What happened

| | |
|---|---|
| Encryption preflight | Passed: "Encryption ready · AES-256-GCM self-test passed on this server · key generation 1" |
| Validation request | `GET https://nnps.instructure.com/api/v1/users/self/profile` |
| Canvas's answer | **403** |
| NORTHSTAR's message | "Canvas accepted the token but refused to share your profile with it." |
| Result | Nothing saved. Canvas was not contacted further |

The owner's token was never handled outside NORTHSTAR's token field. This analysis used only the owner's description and synthetic responses.

## 2. Root cause

`apps/web/server/bff/handler.ts` (5.0.5.5, `saveCredential`, lines 298–317) authenticated a token **only** through `users/self/profile`:
- **every** 403 from that endpoint was a fatal validation failure (`token-forbidden`);
- **every** 200 without a numeric Canvas `id` was a schema failure.

The credential record also required `user.externalId`.

That conflates two different Canvas answers (Canvas REST API documentation, "Authentication" and "Throttling"):

| Canvas answer | Meaning |
|---|---|
| **401** ("Invalid access token") | Canvas does not accept the token: mistyped, expired or deleted |
| **403** ("user not authorized to perform that action") | Canvas **accepted** the token, but it may not read *this* resource. The cause can be the user's role, an account setting or the token's scope |
| **403 "Rate Limit Exceeded"** (or 429) | Throttling, not a permission answer |

A school can deny the profile to students while still letting them read their own courses, enrollments, assignments and grades. Under 5.0.5.5 such a token could never be saved, although every other approved read might have worked.

**Not affected:**
- Sync was not affected once connected: `provider-sync.ts` already treats a profile `permission-denied` as non-fatal and judges each scope on its own answer.
- The read route (`/provider/read`) already maps 403 to `forbidden` for that one scope only, and erases the credential only on 401.

## 3. Fix (5.0.5.6)

**Validation** (`handler.ts` `saveCredential`, `validationProbe`, `profileIdentity`):
1. `GET /api/v1/users/self/profile` (allowlisted).
   - 200 with a valid Canvas id: that identity is stored. **Done**: no other request is made.
   - **401**: authentication rejected (`token-rejected`); nothing saved; counts as a failed attempt.
   - **403 "Rate Limit Exceeded" or 429**: `rate-limited`; nothing saved; **not** counted as a failed token.
   - **403** (permission), or a 200 without a usable id: the profile is **unavailable**; go to step 2.
   - Network error or timeout: 504. Redirect or 5xx: 502. Nothing saved.
2. One page (`per_page=1`) of the allowlisted **courses** list (`GET /api/v1/courses`, with the same path and query keys as the allowlist).
   - 200 with a JSON array: the token is authenticated.
   - 403: try step 3.
   - 401: rejected.
   - Malformed: `schema`, nothing saved.
   - Throttling or network failure: as in step 1.
3. One page of the allowlisted **own enrollments** (`GET /api/v1/users/self/enrollments`), with the same rules.
4. If profile, courses and enrollments are all 403: `token-forbidden`. The new message is "Canvas recognized this token, but it may not read your profile, courses or enrollments, so NORTHSTAR cannot use it. Nothing was saved." It counts as a failed attempt.

**Identity:** with the profile unavailable, the record is saved with `user: null`. **No Canvas user id is invented.**
- Submissions use `student_ids[]=self`; enrollments use `users/self`. Nothing needs the id.
- The status reports `credential.profile: "available" | "unavailable"`.
- The audit records `connected` (or `replaced`), then `profile-unavailable:forbidden` or `profile-unavailable:unreadable`.

**Unchanged:**
- AES-256-GCM envelope with account and host binding.
- Reauthentication within 15 minutes.
- The credential save limits and the failed-validation limiter.
- CSRF and app-header checks; the strict configured host; `redirect: "manual"`; audit redaction.
- The 12-resource GET-only allowlist: the probes reuse `canvasUrlFor` for `profile`, `courses` and `enrollments`, and only `per_page` changes.
- The D1 schema and migrations: the record is JSON in `canvas_credentials.record`, and a null `user` needs no schema change.

**UI** (`ProviderViews.tsx` `PersonalTokenPanel`; new pure module `src/domain/token-connection-summary.ts`). The Canvas page now distinguishes:

| State | What the page shows |
|---|---|
| Authentication rejected | The error message on save. After a revocation: "Canvas no longer accepts this token: it was revoked, expired or deleted…" |
| Connected, profile unavailable | "Profile unavailable · Canvas accepted this token but does not let it read your profile, so NORTHSTAR shows no name. Courses and the other resources it may read synchronize normally." The save message says so as well |
| Connected, synchronizing | "Synchronizing with Canvas… N pages read so far." |
| Connected, some resources not permitted | "Synchronized, except what Canvas does not let this token read: files (1 course). Everything else is current." Each refused resource is named, with its course count. The profile alone does not count |
| Fully synchronized | "Fully synchronized. Last run …" |
| Other failures | "Connected, but the last synchronization failed / will be retried / waits for the network…". These are never shown as synchronized |

## 4. Tests (simulated tenant and synthetic answers only)

| Suite | What it covers | Result |
|---|---|---|
| `server/bff/token-validation.test.ts` (new) | The owner's failure reproduced (fixture scenario `profile-forbidden`) | **12 tests, passed** |
| | Per-resource answers after connecting: profile read 403, courses and enrollments 200, credential stays active | |
| | 200 profile (identity stored, no other request) | |
| | 401 profile | |
| | 403 profile then 401 courses | |
| | Restricted token (profile and courses 403, enrollments 200) | |
| | All three 403 | |
| | Malformed confirming reads (object, HTML, broken JSON) | |
| | Missing profile id | |
| | Throttling (403 Rate Limit Exceeded, 429), which does not lock out a later valid save | |
| | Network errors and timeouts, a 503 | |
| | Every probe is an allowlisted GET to the configured host; the token is in no response, log or stored record | |
| **Negative control** | Run against the 5.0.5.5 handler | 10 of the 12 fail, including the reproduction |
| `server/bff/personal-token.test.ts` | Updated: hostile profile answers no longer block the save, but never become an identity; a redirect or 500 still saves nothing | 28 tests, passed |
| `src/domain/token-connection-summary.test.ts` (new) | The five UI states; the resource naming; the contract accepting `profile` as available, unavailable or absent, and refusing other values | 8 tests, passed |
| J122 (Worker journey, local Cloudflare runtime, personal-token mode) | Scenario `profile-forbidden`:<br>• the token is saved with the profile-unavailable note;<br>• the run finishes as "not-permitted: files (1 course)", the simulated tenant's deliberate refusal;<br>• no name is shown;<br>• courses appear;<br>• the audit holds `profile-unavailable:forbidden` and no token | Passed |

**Run before the full qualification:**
- web Vitest: 54 files, 572 tests;
- Worker Vitest: 98;
- Worker journeys: 12/12;
- typecheck;
- build: JS 811.60 kB (gzip 236.53 kB);
- bundle budgets passed.

**Full qualification:**
- `qualify.sh` on `28f840b`: 26/26 (evidence/QUALIFICATION-5.0.5.6-28f840b.md).
- GitHub run 48358442365: qualification success.
- Web Qualification run 48358456965: success.

**Deployment:** run 48358442365 is waiting for the owner's approval.

**Not verified:** these tests show how NORTHSTAR handles Canvas's documented answers. They do not show what `nnps.instructure.com` permits this token. That becomes known only when the owner connects on the deployed 5.0.5.6.
