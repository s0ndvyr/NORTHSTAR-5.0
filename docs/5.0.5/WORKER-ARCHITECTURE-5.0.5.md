# Phase 5.0.5 — The `northstar-505` Worker (WP-3)

**Status: implemented and qualified in the local Cloudflare runtime. NOT deployed** (deployment not authorized, Addendum §4).

**Source:** `apps/worker` (commit `6643da9`, with the qualification-tooling fix `e0878cd`).

## 1. What the owner decided

"Keep the frozen 4.4 northstar-bridge Worker unchanged… Create a separately named 5.0.5 Worker and its own configuration. Keep credentials and provider secrets server-side. Design durable session and usage storage where justified. Include authentication, authorization, abuse protection, rate limiting, and auditability. Preserve the Canvas read-only boundary. Keep the application usable with truthful unavailable states." (Addendum §4)

## 2. Shape

| Part | Implementation |
|---|---|
| Name and configuration | `northstar-505`, `apps/worker/wrangler.jsonc`. The 4.4 configuration (root `wrangler.jsonc`, `northstar-bridge`) is not read, changed or reused |
| Static application | `apps/web/dist` through the Workers static-assets binding. Every request passes through the Worker (`run_worker_first`), so security headers apply to the app's files too |
| Canvas BFF | The existing `apps/web/server/bff` handler, mounted unchanged. Only its session storage is supplied by the Worker (D1). The 12-entry GET allowlist and the NSX-027 gate are the BFF's own and are not reimplemented |
| Durable storage | One D1 database (`migrations/0001_initial.sql`): owner sessions, BFF sessions, rate-limit counters, audit events |
| AI | **Not present.** No AI binding and no AI route in WP-3. Work package 5 adds them behind the zero-spend gate |

## 3. Routes

All API routes are under `/api/northstar/v1`. Anything else under `/api/` answers 404.

| Route | Access | Purpose |
|---|---|---|
| `GET /health` | Public | `{ worker, version, ok }`. No data |
| `GET /owner/session` | App header | Whether this browser holds an owner session; whether sign-in is configured |
| `POST /owner/login` | App header, rate-limited | Owner passphrase sign-in |
| `POST /owner/logout` | App header | Revokes the session server-side |
| `GET /owner/audit` | Owner | The last 100 audit events |
| BFF routes (`/connection`, `/oauth/start`, `/oauth/callback`, `/disconnect`, `/provider/read`) | Owner, rate-limited | As in 5.0.1–5.0.4, unchanged |
| `/ai/status`, `/ai/respond`, `/ai/qualification`, `/ai/qualification/run` | Owner, app header, rate-limited (also 30 AI requests per 10 minutes) | Added in WP-5. Closed by default: every route answers "unavailable" with the reason (AI-FOUNDATION-5.0.5.md) |
| `/simulated/scenario` | Owner | Exists only when the simulated provider is active, which is refused on any non-local origin |

## 4. Controls

| Control | How |
|---|---|
| Owner authentication | The passphrase is never stored. The Worker holds only a PBKDF2-SHA-256 hash (100,000 iterations, the Workers runtime maximum; 16-byte random salt) in the secret `NORTHSTAR_OWNER_PASSPHRASE_HASH`, made on the owner's computer by `npm run owner:hash` |
| Owner session | A random 256-bit token in the cookie `northstar_owner` (HttpOnly; SameSite=Lax; Path=/; Secure on https; 30 days, the 5.0.1 session default). D1 stores only its SHA-256. Logout deletes the row. Expired rows are refused and deleted |
| Why SameSite=Lax | The return from Canvas's authorization screen is a cross-site top-level navigation. Strict would drop the cookie there. Every state-changing route also requires the custom header and same-origin `Origin` / `Sec-Fetch-Site` |
| CSRF | Custom header `x-northstar-bff: 1` (a cross-site page cannot send it without a preflight, which is never granted). `Origin` must equal the public origin when sent. `Sec-Fetch-Site` must be same-origin when sent. No CORS, ever |
| Authorization | Every Canvas route needs an owner session. A Canvas session cookie alone is not enough (journey J101, Worker test "owner logout closes Canvas access") |
| Rate limits | Login: 5 failures per client per 15 minutes, and 30 failures per hour across all clients; each attempt is counted atomically **before** the PBKDF2 work and given back on success (WP-7 fix SR-01). API: 600 requests per owner session per 10 minutes. Unauthenticated requests are refused without a database write |
| Audit | `audit_events`: owner sign-in (success, failure, rate-limited, not configured), sign-out, API rate limiting, Canvas authorization start and callback, disconnect, and failed reads. Never a passphrase, token, secret, request body or academic content. The client is a 16-character HMAC tag of the connecting address keyed by the Worker secret, not the address. Kept 90 days |
| Canvas tokens | Sealed with AES-256-GCM by the BFF (unchanged). The D1 row key is the SHA-256 of the BFF session identifier, and the identifier is not in the row, so reading the database yields no usable session |
| Canvas read-only boundary | Unchanged BFF. Mode `off` by default. Mode `canvas` keeps the NSX-027 gate closed without `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD`. Mode `simulated` is refused unless the public origin is `http://127.0.0.1` or `http://localhost`, so a deployed Worker can never present simulated data as Canvas data |
| Security headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, a `Permissions-Policy`, `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'` (the application's own script and style policy is unchanged), and HSTS on https |
| Fail closed | Missing or malformed passphrase hash: sign-in impossible, every API route closed. Missing Worker secret, unknown mode or bad Canvas configuration: Canvas routes answer "unavailable". Unexpected errors: 500 without detail |

## 5. Application changes (truthful states)

| State the server reports | What the app shows (Canvas page) |
|---|---|
| Owner sign-in required | "This NORTHSTAR server is protected…", an owner sign-in panel; no Connect button |
| Sign-in not configured | "Owner sign-in is not configured on this server, so its Canvas and AI features stay closed." |
| Canvas not configured (mode `off`) | The server's reason, and "No request was made to Canvas." |
| Signed in | A "Sign out of this server" button |

Everything stored on the device keeps working without signing in (journey J99). The passphrase is sent only to the same-origin server and is never stored in the browser (journeys J100 and J101).

## 6. Qualification (local runtime only)

| Evidence | Result |
|---|---|
| `apps/worker` tests: the real Worker in workerd with a local D1 database and the real migrations (`createTestHarness`) | 26 passed |
| Browser journeys J99–J103: the production build served by the Worker under `wrangler dev --local` (local D1, simulated provider) in Chromium | 5 passed |
| `wrangler deploy --dry-run`: bundles (≈ 80 KB) and validates the configuration; uploads nothing | Passed |
| BFF session-store unit tests (`apps/web/server/bff/session-store.test.ts`), including a restart with a durable store | 7 passed |
| Full `qualify.sh` (web + Worker) on `e0878cd` | **ALL STEPS PASSED** (evidence/QUALIFICATION-WP3-5.0.5.md) |

No Cloudflare account was used. Wrangler's anonymous telemetry is switched off for test and qualification runs (`WRANGLER_SEND_METRICS=false`); one earlier manual dry run may have sent anonymous usage telemetry before that was set.

## 7. Known limitations (recorded, not hidden)

1. **One upstream read per session at a time** holds within one Worker isolate only. Across isolates, two reads of one session could run together. The app's sync engine reads sequentially, so this is a defence-in-depth gap, not a normal path.
2. **Refresh-token race across isolates.** If two isolates refresh the same Canvas token at the same moment, one may store a token the other has already rotated, and the next read asks for reauthorization. Rare; safe (fails closed); recorded for the security review.
3. **Global login limit as a lockout lever.** Thirty failures per hour from anyone locks every client out for the rest of that hour, including the owner. That is the price of resisting distributed guessing against a single account. The owner can still use everything stored on the device.
4. **No scheduled cleanup.** Expired rows are removed on access and on each successful sign-in. A cron trigger would need deployment; it is described in the deployment guide.
5. **Workers Free limits.** D1 on Workers Free allows 100,000 row writes and 5 million row reads a day. These limits fail rather than bill. A signed-in request costs about one read and one write.
6. **Static files are public.** The app shell contains no secrets or data, and must load for the PWA and for the sign-in screen. Every data route is behind owner sign-in.

## 8. Not done, by decision

- No deployment, no D1 database created in any account, no DNS, no production binding (Addendum §4).
- No AI binding or route (work package 5).
- No personal-access-token path (Addendum §3).
