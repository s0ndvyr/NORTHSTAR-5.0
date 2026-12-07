# Phase 5.0.5 — Security and Privacy Review (WP-7, AC-15)

**Reviewer:** Claude (source review, plus tests in the local Cloudflare runtime and in Chromium).
**Scope:**
- the `northstar-505` Worker (`apps/worker`);
- the AI service and routes;
- the app's new AI Workspace, Self-check and workspace archive;
- the unchanged Canvas BFF as mounted in the Worker;
- qualification tooling.

**This is not an independent security audit.**
- No penetration test was run.
- No deployed system was examined, because nothing is deployed.
- No Cloudflare account was used.

The status column "Security reviewed" in the tracker means **this documented review**. It does not mean third-party assurance.

## 1. Method

1. Read every file in `apps/worker/src` (except generated types) and the 5.0.5 changes to `apps/web/server/bff`. Read the new app modules `ai-contract.ts`, `ai-privacy.ts`, `ai-zero-spend.ts`, `ai-models.ts`, `AIWorkspace.tsx`, `workspace-kind.ts` and `public/sw.js` (the API exclusion).
2. Compared against the 5.0.4 closure commit `c3e3b5c`:
   - Canvas allowlist (`apps/web/server/bff/canvas-allowlist.ts`, `apps/web/src/domain/canvas-resources.ts`): **no change**.
   - Frozen 4.4 Worker (`wrangler.jsonc` at the repository root, `canvas-bridge/`): **no change**.
   - Workflows: one change, in `northstar-web-qualification.yml`. It adds local Worker qualification steps; no deployment step was added and `deploy-canvas-bridge.yml` is unchanged.
3. Searched for code-execution and HTML-injection sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`) in app and Worker source. **None.**
4. Searched for logging in the Worker and BFF (`console.*`). **None.** Nothing about a request is written to platform logs by NORTHSTAR code.
5. Wrote tests for every defect fixed below, then ran the full qualification (§6).

## 2. Findings fixed in this review

| ID | Severity | Finding | Fix | Test |
|---|---|---|---|---|
| SR-01 | **Medium** | **Login limit bypassable by concurrency.** The limiter read the failure count, then ran the PBKDF2 check, and counted a failure only afterwards. Many guesses sent at once all passed the read before any was counted, so the 5-per-15-minutes and 30-per-hour limits did not bound parallel guessing | Each attempt is now counted **atomically before** the passphrase check, by a conditional upsert that refuses at the limit. A successful sign-in gives its attempt back, so the limits still count failures. The read-only pre-check stays, so a locked-out client still causes no database write | Worker tests "concurrent guesses cannot pass the limit together" (12 parallel guesses: exactly 5 checked, 7 refused, 5 audited failures) and "a successful sign-in gives its attempt back" |
| SR-02 | Low | The AI call's 30-second timer was never cleared after the model answered | Cleared in `finally` | Existing AI service tests |
| SR-03 | Low (truthfulness) | If the usage reservation could not be **written**, the refusal said "allowance used up". Failing closed was correct, but the reason was wrong | Reported as `usage-unknown` ("today's usage could not be checked"). It is not counted as a cap refusal | AI test "fails closed, and says so truthfully, when the reservation cannot be written" |
| SR-04 | Low (privacy hygiene) | Wrangler's anonymous usage telemetry was off only when the person running `qualify.sh` set it, and was not set in CI | `qualify.sh` exports `WRANGLER_SEND_METRICS=false`. The CI workflow sets the same | Qualification log of the review commit |

Also found and fixed during WP-6 qualification, recorded here for completeness: **light-theme contrast of two AI Workspace hints was 3.01:1**, below WCAG AA (fix `3fdc77e`).

## 3. Controls verified

| Area | Control | Evidence |
|---|---|---|
| Owner authentication | No API route except `/health` and the login itself works without an owner session. Passphrase stored only as PBKDF2-SHA-256 in a secret. Session token is 256 bits, stored as SHA-256. HttpOnly, SameSite=Lax cookie. Logout revokes server-side. Expired and forged cookies refused | Worker tests (AC-03); J99–J101 |
| CSRF | Custom header required on every owner and AI route. `Origin` must be the public origin when sent. `Sec-Fetch-Site` must be same-origin when sent. No CORS headers are ever sent | Worker tests "login requires the app header…", AI tests "trusted request" |
| Rate limiting | Login: 5 per client per 15 minutes and 30 per hour overall, now atomic (SR-01). API: 600 per owner session per 10 minutes. AI: 30 per owner session per 10 minutes. Unauthenticated requests cause no database writes | Worker tests |
| Audit | Security events only. No passphrase, token, request body, question, context or answer. Client recorded as an HMAC tag. 90-day retention | Worker test "records failures, the lockout and no secret"; AI tests (audit holds the outcome, model id and Neurons only) |
| Secrets at rest | Canvas tokens sealed (AES-256-GCM). BFF and owner session keys hashed. No secret in `wrangler.jsonc`, the repository or the app bundle | Worker tests; architecture guard; qualification's production audit |
| Canvas boundary | GET-only 12-entry allowlist unchanged. NSX-027 gate closed without the authorization record. Simulated mode refused on any non-local origin. No personal-access-token path (Addendum §3) | Worker tests (mode `canvas` without record; simulated refused); BFF tests |
| Strict $0 | No call without a verification, a binding and a qualified model. Never a fallback or a paid-billing model. Upper-bound reservation, atomic against the cap (≤ 9,000). Fails closed on an unreadable or unwritable ledger (SR-03). No retry. Never an AI Gateway | `ai-zero-spend.test.ts`; Worker AI tests including concurrency |
| AI privacy | Nothing selected by default. Grades and notes need permission per request. Categories and sources shown before sending. Secrets scrubbed in the app and again in the Worker. The server keeps no question, context or answer. The service worker never caches `/api/` | `ai-privacy.test.ts`; J104; Worker AI tests; `sw.js` |
| Untrusted content | Retrieved academic content is framed as DATA in the system prompt. Model output rendered as plain text, never HTML, never executed. No tools or actions are given to the model | Source review; J104 |
| Practice | Personal and ungraded. No timer, score store, attempt record or submission. Nothing sent to Canvas | `practice-check.test.ts`; J105 |
| Workspaces | Demo archived byte for byte before an empty personal workspace is saved. Nothing replaced if archiving fails. Archives never deleted by the app | `workspace-kind.test.ts`; J106 |
| Headers | `nosniff`, `X-Frame-Options: DENY`, `no-referrer`, COOP, Permissions-Policy, `frame-ancestors 'none'`, HSTS on https. The app's own CSP is unchanged | Worker test "serves the application's index with security headers"; CSP-enforced qualification run |

## 4. Residual risks (accepted or awaiting a decision; not hidden)

| ID | Risk | Why it remains | Mitigation |
|---|---|---|---|
| RR-01 | **PBKDF2 at 100,000 iterations** is below current guidance for PBKDF2-HMAC-SHA-256 (OWASP's cheat sheet recommends a far higher count) | The Workers runtime refuses higher counts (`PBKDF2_MAX_ITERATIONS`) | Hash exists only in the Worker's secret store. Minimum passphrase length is 12. Online guessing is limited (SR-01). An offline attack needs a secret-store leak. **Owner action:** use a long, unique passphrase |
| RR-02 | **Global lockout lever:** 30 failures per hour from anyone locks every client, the owner included, for the rest of that hour | Deliberate trade against distributed guessing on a single account | Everything stored on the device keeps working while signed out (J99). Recorded in WORKER-ARCHITECTURE §7.3 |
| RR-03 | Two upstream reads of one Canvas session can run together across isolates; a cross-isolate refresh-token race can force reauthorization | Per-session queues are per isolate | The sync engine reads sequentially. The race fails closed (asks for reauthorization). WORKER-ARCHITECTURE §7.1–7.2 |
| RR-04 | An unauthenticated flood costs one D1 read per request (owner-session lookup, only when a cookie is presented) | Inherent to cookie authentication | Requests without a well-formed cookie are refused before any query. D1 limits on Workers Free fail rather than bill. Cloudflare's platform DDoS protection applies. Any extra edge rule is an owner choice at deployment and is not assumed |
| RR-05 | **Prompt injection** in shared academic text may still steer a model's wording | System prompts reduce but cannot eliminate it | The model has no tools and no actions. Output is plain text shown to the owner only. Model-qualification case Q4 measures resistance before any model is allowed |
| RR-06 | **Secret scrubbing is pattern-based.** A secret typed without a recognizable shape (for example a bare password) could be sent | No scrubber can recognise every secret | The AI Workspace says "Never sent: passwords, tokens, cookies or other secrets". Nothing is selected by default. The categories and sources are shown before sending |
| RR-07 | Archived workspaces take browser storage space, and a full quota stops further archiving | localStorage quota | A failed archive replaces nothing (tested). Archives can be downloaded |
| RR-08 | Static app files are public | Needed for the PWA and the sign-in screen | The shell holds no data or secrets. Every data route needs owner sign-in |
| RR-09 | Requests without `Origin` and `Sec-Fetch-Site` (non-browser clients) are accepted if they carry the header and a valid owner cookie | Older browsers and same-origin GETs may omit both | A valid owner cookie is still required. A non-browser client holding the owner's cookie already has the owner's access |

## 5. Not reviewed, and why

- **A deployed Worker, real TLS, real Cloudflare settings and real D1:** nothing is deployed (Addendum §4). See the deployment guide's verification steps.
- **A real Canvas tenant:** the NSX-027 authorization has not been obtained.
- **A real model:** the gates are closed (AI-FOUNDATION §2).
- **Dependency vulnerabilities beyond the qualification's production `npm audit` step.**
- **The physical iPad and installed PWA:** these need the owner's device.

## 6. Evidence

Qualification of the review commit: `docs/5.0.5/evidence/QUALIFICATION-WP7-5.0.5.md` and its log.
