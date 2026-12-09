# Phase 5.0.1 — Security, Privacy and Permissions

Deliverable 11. Requirements: NS-SEC-001, NS-SEC-002, NS-SEC-003, NS-CAI-009, NS-CAN-011, NS-SCOPE-001. This is a development-level threat review of the code as built; a dynamic security assessment against the chosen host belongs to formal qualification and 5.0.6 (D-4).

## 1. Threat model summary

| Asset | Threat | Control (code) | Evidence |
|---|---|---|---|
| Canvas access/refresh tokens | Theft from the browser, logs or storage | Tokens exist only server-side, sealed AES-256-GCM (`crypto.ts`); the browser holds an opaque HttpOnly cookie; logs carry route/resource/status/class/duration/cost only, plus `redact()` defence in depth | `bff-security.test.ts`: "never sends a provider token…", "logs no secrets…" |
| Client secret | Exposure | Environment variable only; never in responses, bundles or the repository; config refuses missing/short secrets | "refuses insecure or incomplete real-Canvas configuration" |
| Session | Fixation, CSRF, cross-site use | Session ID rotated after authorization; SameSite=Lax; Path-scoped; Secure on https; custom header `x-northstar-bff` required (forces CORS preflight, never granted); `Origin` and `Sec-Fetch-Site` checks; OAuth `state` single-use with 10-minute TTL | "issues an HttpOnly, SameSite, path-scoped session cookie and rotates it", "rejects requests without the app header…", "rejects an OAuth callback with a wrong or replayed state" |
| BFF as an open proxy | SSRF / data exfiltration through the bridge | Closed resource vocabulary; URLs built server-side; parameters validated by pattern; next links must stay on the same tenant endpoint with the same query; cursors HMAC-signed and bound to session and scope; redirects not followed; 5 MB / 20 s bounds | "refuses unknown resources… path injection", "rejects a tampered pagination cursor…", "only follows next links on the same tenant endpoint" |
| Institution data | Writes or excess reads | Read-only allowlist (guard-enforced: no non-GET outside the OAuth token endpoint; no quiz/discussion/upload paths); least-privilege developer-key scopes; own enrollments/submissions only (`self`) | architecture guard negative controls; "requests least-privilege, read-only developer-key scopes" |
| Unauthorized live access | Use of the API without the required permission | NSX-027 gate: `canvas` mode refuses OAuth and reads until the written authorization record is configured | "without a written authorization record the gate is closed" |
| The UI | Injection through provider content | Provider HTML is reduced to text + validated https links; no `innerHTML`/`dangerouslySetInnerHTML` (guard); CSP `script-src 'self'`; Canvas links must be on the tenant origin; external links `noopener noreferrer` | `canvas-mapping.test.ts` sanitization cases; J48/J50 ("not.toContainText alert/document.cookie") |
| Untrusted provider data | Malformed or hostile JSON, 64-bit IDs | Schema validation per record and per page; rejection counted; previous snapshot kept | mapping and sync tests (malformed pages, unsafe IDs) |
| Provider failures | One failure taking down the app | Per-scope isolation; bounded retries; stops on 401/network; the UI keeps cached data | sync tests (403 isolation, outage, revocation) |
| Simulated provider confused with Canvas | Misrepresentation | Separate mode; `.invalid` tenant; labels on the Canvas page, indicator and source notes; scenario endpoint 404 in canvas mode | J47, "the simulated scenario switch exists only in simulated mode" |

## 2. Permission-aware retrieval and display

The BFF reports `grantedResources`; the engine skips reads that are not granted; a 403 marks only that scope `permission-denied` and the UI says so in place ("This course does not let NORTHSTAR list its files"). Hidden or unposted grades stay `null` and are labelled "Score not visible to you yet" — never 0. The assistant context contract excludes official grades and personal notes unless explicitly allowed.

## 3. Disconnect, expiry and revocation

Expiry: refreshed server-side 2 minutes before expiry and once after a 401. Revocation or failed refresh: session tokens forgotten, state `needs-reauthorization`, reads stop (waiting-for-auth, no retry loop), cached data stays and is labelled stale. Disconnect: revocation request to Canvas, session deleted, cookie cleared; the user chooses whether to keep cached Canvas records. "Remove all Canvas data" removes every provider-sourced item and the connection (J58). Personal data is always kept unless the user separately confirms "Delete my plans for Canvas items". Authentication methods compared with 4.4: CANVAS-AUTHENTICATION-ARCHITECTURE-REVIEW.md.

## 4. Data minimization and local storage

Stored: only the fields in the field authority matrix. Not stored: tokens, signed URLs, request/response bodies outside mapped fields, other users' data, grades or feedback in history/events/logs. Local data is plaintext at rest in IndexedDB, as for the 5.0.0 stores (residual risk carried, R-501-07); single-user device scope.

## 5. Policy transparency (Instructure API Policy)

The Canvas page states that NORTHSTAR is an independent organizer, not part of Canvas; no Canvas branding or mirroring is used; the assistant contract makes no model call. Live use remains subject to NS-CAN-011.
