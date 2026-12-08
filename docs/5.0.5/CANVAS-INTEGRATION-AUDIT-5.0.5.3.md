# NORTHSTAR 5.0.5.3: Canvas integration audit and gap analysis

**Date:** 2026-12-08
**Baseline:** production release 5.0.5.2, commit `43413cc` (Worker `northstar-505`, https://northstar-505.s0ndvyr.workers.dev). On 2026-12-08 the production live checks passed 22 of 22.
**Branch:** `claude/northstar-5-0-1-impl-re525z`

**Scope of the audit.** The audit covers:
- the Canvas OAuth server (the "BFF");
- the browser sync engine and its local store;
- the academic projection, which turns Canvas data into the courses, assignments, events, grades and resources every workspace shows;
- the workspaces themselves;
- the Worker deployment path.

The audit was done by reading the code and its tests. **Nothing here comes from a real Canvas connection.** None exists, and none may be made until the NSX-027 written authorization is recorded.

**Status words used in this document**

| Word | Meaning |
|---|---|
| **complete** | Implemented and covered by automated tests. |
| **partial** | Works, but with a gap that is listed. |
| **incorrect** | Does something wrong. |
| **missing** | Not implemented. |

A "complete" item has still only been proven against the simulated Canvas tenant. Real-Canvas behaviour is listed separately in §6.

## 1. What is already complete

| Area | Component | Evidence |
|---|---|---|
| OAuth | Authorization-code flow run entirely by the server (`apps/web/server/bff/handler.ts`). The client secret is used only in the server's request to Canvas's token endpoint. | `bff-security.test.ts` "never sends a provider token or client secret to the browser" |
| OAuth | `state`: 24 random bytes, kept on the server, single use, valid for 10 minutes. A forged state does not consume the real one. | "rejects an OAuth callback with a wrong or replayed state" |
| OAuth | Session fixation defence: the authorized session gets a new identifier. The cookie is HttpOnly, SameSite=Lax, limited to `/api/northstar/v1`, and Secure on https. | "issues an HttpOnly … cookie and rotates it after authorization" |
| Credentials | Access and refresh tokens are sealed with AES-256-GCM using a key derived from `NORTHSTAR_BFF_SECRET`. D1 stores only the sealed copy, and the session is keyed by a SHA-256 hash of its identifier. | `crypto.ts`, `apps/worker/src/d1-session-store.ts`, Worker tests |
| Credentials | Refresh happens 120 s before expiry, and once again after a 401. A rejected refresh puts the connection into "needs reauthorization". | "two browser sessions hold independent authorizations …" |
| Credentials | No cross-user exposure. The Worker requires the owner's session on every API route. Canvas authorizations are per session, and pagination cursors are HMAC-signed and bound to the session and the scope. | cursor tests; Worker `index.ts` tests |
| Least privilege | 12 read-only `GET` endpoints (the "allowlist"). Each is requested as a `url:GET|…` scope. There are no write routes, no generic proxy, no redirect following, a 20 s timeout and a 5 MB limit. | "refuses unknown resources …", "requests least-privilege, read-only developer-key scopes" |
| Gate | Without `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD` (NSX-027), OAuth cannot start and no read is possible. Production runs Stage A, with Canvas off, and `deploy-guard.mjs` refuses any Canvas setting. | gate tests; `deployment.test.ts` |
| Courses | Canvas IDs are kept as external references, and NORTHSTAR keeps a permanent canonical identity for each course. Cross-listed sections, concluded courses and archived courses keep their history. Records reappear without duplicates. | `canvas-mapping.test.ts`, `provider-store.test.ts`, `course-lifecycle.test.ts` |
| Assignments | Metadata, submission state, comments, rubric feedback and the "Open in Canvas" link are shown. Submitted and Graded come only from Canvas's own submission record and are never inferred. Destination routing sends Google Docs to Google, external tools to the external tool, and written or PDF work to the Canvas destination. NORTHSTAR never claims a submission. | `academic-projection.test.ts`, `assignment-destination.test.ts`, `assignment-lifecycle*.test.ts` |
| Calendar | Events are deduplicated by canonical identity. Changes and deletions are handled through missing-read tombstones (two complete reads). Events merge with personal events, several per day. | `calendar-model.test.ts`, `provider-store.test.ts` |
| Grades | Grades are projected read-only from the Canvas submission, with score, points, status and the latest comment. Personal grade records are separate and labelled PERSONAL. There is no write path to Canvas. | `academic-projection.test.ts`, `course-progress-and-grade-labels.test.ts` |
| Content | Modules, module items, pages (body capped at 20,000 characters, `MAX_PROVIDER_TEXT_CHARS`), files (metadata and link only) and navigation links. | `resource-library.test.ts`, `provider-references.test.ts` |
| Sync | Reads run one after another with checkpoints; an interrupted run resumes. A failure in one scope does not stop the others. Retries back off: 3 attempts, 1 s base, 30 s maximum. A run can wait for authorization or for the network. A tab lease stops two tabs syncing at once. Rate-limit headers are honoured. History is capped at 400 entries (`MAX_HISTORY`) and runs at 30 (`MAX_RUNS`). | `provider-sync.test.ts`, `provider-lifecycle.test.ts` |
| Outage safety | A failed or partial read never removes data. Only two complete reads that omit a record make it unavailable. Disconnecting keeps cached data unless the owner chooses to remove it. | "outage-page-2" and "malformed-pages" scenarios; recovery acceptance tests A and B |
| Freshness | `FRESHNESS_POLICY` is: current up to 6 h, aging up to 24 h, stale after that. Not connected means stale. A record no longer returned is unavailable. A record with no successful read is unknown. A failed refresh is shown next to the freshness and does not change it. | freshness boundary tests (5.0.1 C5) |
| Workspaces | Overview, Assignments, Courses, Calendar, Gradebook, Resources, Review Center, Search and the AI context all read the one projection. Origin labels are CANVAS, PERSONAL or DEMO. The AI context lists each source with its origin and freshness. | `cross-workspace.test.ts`, journeys |

## 2. Partially implemented or incorrect

| # | Finding | Severity | Status |
|---|---|---|---|
| G-1 | **A temporary Canvas outage at the token endpoint destroys the authorization.** `refresh()` returns `null` for every non-OK answer, a 503 included, and the caller then calls `requireReauthorization()`, which deletes the sealed tokens. A Canvas maintenance window during a refresh therefore forces the owner to authorize again, although the refresh token is still valid. Only a definitive rejection (400/401, for example `invalid_grant`) should do that. | High (reliability) | **incorrect**: fixed in 5.0.5.3 |
| G-2 | **There is no PKCE** (RFC 7636). It is defence in depth for a server-side confidential client. Canvas ignores parameters it does not support (RFC 6749 §3.1), so sending them does no harm. Whether this Canvas tenant enforces PKCE cannot be checked from here: the Canvas documentation hosts cannot be reached from the build environment. It is confirmed at the real acceptance (§6). | Medium | **missing**: added in 5.0.5.3 (S256) |
| G-3 | **`state` is compared with `!==`**, which is not a constant-time comparison. The value is single use and random, so the risk is theoretical, but a constant-time comparison is the standard. | Low | **partial**: fixed in 5.0.5.3 |
| G-4 | **Revocation on disconnect can silently fail.** The `DELETE /login/oauth2/token` call uses the current access token. If that token has expired, Canvas refuses it and the grant, including its refresh token, stays valid at Canvas. The interface still says "Disconnecting revokes the authorization". | Medium | **incorrect**: fixed in 5.0.5.3. The server refreshes first if needed, reports whether Canvas confirmed the revocation, and the interface tells the owner what to do if Canvas did not confirm it. |
| G-5 | **A session that expires after 30 days is deleted without revoking its grant at Canvas.** | Low | **partial**: fixed in 5.0.5.3, with a best-effort revocation before deletion. |
| G-6 | **There is no scheduled sync while the app stays open, and none when the app is opened.** Automatic refresh runs only when the tab becomes visible again. An iPad that opens NORTHSTAR, or keeps it on screen, does not refresh even when the data is older than the 30-minute setting. | High (sync reliability) | **missing**: fixed in 5.0.5.3. A tested `autoRefreshDue` rule is now checked when the app opens, when the tab becomes visible and once a minute while it stays visible. |
| G-7 | **Gradebook rows for Canvas grades show the origin but not the freshness** ("as of" time, aging, stale). Every other workspace shows the freshness of Canvas data. | Medium | **partial**: fixed in 5.0.5.3 |
| G-8 | **The deployment path cannot carry a real Canvas configuration.** `deploy-guard.mjs` accepts only Stage A, and the workflow cannot upload the developer key secret. When the authorization arrives, there is no qualified way to deploy it. | High (blocks Stage 8) | **missing**: added in 5.0.5.3 as a **Stage D** guard. It validates the institutional values and uploads `NORTHSTAR_CANVAS_CLIENT_SECRET` from the GitHub environment secret. The committed configuration **stays Stage A**, with Canvas off. |
| G-9 | **The simulated authorization server accepted any revocation**, even with an unknown or expired token, so the tests could not see G-4. | Test gap | fixed in 5.0.5.3 |
| G-10 | **The Canvas connection is held per browser session, by an HttpOnly cookie.** On iPad, Safari and an installed Home Screen app keep separate cookie stores, so each authorizes once. Signing the owner out does not revoke the Canvas grant, although every Canvas route then refuses requests, because each requires the owner's session. | Informational | **kept.** It was designed this way and isolates browsers from each other; changing it would mean rebuilding the server's session model. It is documented for the owner (§7). |

## 3. Missing components that need no institutional credentials

These are G-1 to G-9 above. All are implemented in 5.0.5.3 with tests; see the 5.0.5.3 tracker in `PHASE-TRACKER-5.0.5.md`. Nothing else was found missing within the authorized scope.

**Deliberately not added**, because each would expand the scope:
- discussions and announcement content (deferred to Phase 5.0.3);
- any write operation;
- quizzes;
- submissions;
- grade changes;
- instructor features.

## 4. Required Cloudflare configuration, at Stage D only

| Item | Where | Value |
|---|---|---|
| `NORTHSTAR_BFF_MODE` | `apps/worker/wrangler.jsonc` `vars` | `canvas` |
| `NORTHSTAR_CANVAS_ORIGIN` | same | The school's Canvas origin, for example `https://<school>.instructure.com` (https, no path) |
| `NORTHSTAR_CANVAS_CLIENT_ID` | same | The developer key's **Client ID**, a number. It is not a secret. |
| `NORTHSTAR_CANVAS_RESOURCES` | same | Empty (all 12 read-only endpoints) or a comma-separated subset |
| `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD` | same | The NSX-027 reference, for example `NSX-027 2026-12-15 registrar email` |
| `NORTHSTAR_CANVAS_CLIENT_SECRET` | **GitHub environment `northstar-505` secret**. The deploy workflow copies it to a Worker secret through standard input. | The developer key's **Key** (secret). It must never be put in chat, a file or a commit. |

The GitHub token needs no new permission, and neither does the Cloudflare API token: it already deploys this Worker and manages its secrets. The `NORTHSTAR_BFF_SECRET` and the owner sign-in already exist and are not changed.

## 5. Institutional authorization needed

| Item | Why it is needed |
|---|---|
| **NSX-027 written authorization** for this personal, read-only use | The gate stays closed without it (`CANVAS-AUTHORIZATION-REQUEST-5.0.5.md`). |
| **A Canvas API developer key** issued by the school's Canvas administrator | Canvas OAuth for a third-party app requires one. A student cannot create one. |

The developer key needs these settings:
- **Redirect URI:** `https://northstar-505.s0ndvyr.workers.dev/api/northstar/v1/oauth/callback`
- **Scopes enforced**, limited to the 12 `url:GET|…` scopes listed by `canvasScopesFor` (`apps/web/server/bff/canvas-allowlist.ts`);
- **"Allow Include Parameters" turned on.** The read-only requests for courses, submissions, modules and module items use `include[]` (for example `include[]=submission_comments`). With scopes enforced and this setting off, Canvas refuses those reads. This was found during the audit and is in the owner guide.

**A personal access token is not a substitute** and is not supported.

The owner's step-by-step instructions are in `CANVAS-CONNECTION-OWNER-GUIDE-5.0.5.3.md`.

## 6. Security concerns and what only real acceptance can confirm

- **Confirm at real acceptance** (none of these can be confirmed with simulated data):
  - the tenant accepts the PKCE parameters;
  - the enforced scopes match `canvasScopesFor`;
  - the token response's `expires_in` and `user` fields are as expected;
  - revocation answers 200;
  - pagination `Link` headers stay on the same host and endpoint.
- **Unchanged residual risk:** anyone holding the owner's passphrase and a Canvas-connected browser session can read that Canvas data. The protection is the owner session plus the HttpOnly cookie; there is no second factor.
- **Never logged:** tokens, the client secret, Canvas response bodies or the account ID. A test checks this ("logs no secrets, bodies or tokens").

## 7. Tests added or needed for 5.0.5.3

| Test | Covers |
|---|---|
| The authorization request carries `code_challenge` (S256), and the token exchange carries a matching `code_verifier`. The simulated tenant verifies it, and a wrong verifier is refused. | G-2 |
| A forged state of the same length is refused, and the real state still works. | G-3 |
| A token-endpoint 503 during refresh keeps the authorization and returns a retryable error; the next read succeeds. A definitive `invalid_grant` still requires reauthorization. | G-1 |
| Disconnect with an expired access token refreshes and revokes. Disconnect against a refusing tenant reports "not confirmed". | G-4, G-9 |
| An expired session is revoked before deletion. | G-5 |
| `autoRefreshDue`: connected only, honours the setting (0 = off), interval boundaries, online and visible only, last attempt or last success. | G-6 |
| The Gradebook shows the source note on Canvas grades. | G-7 (journey) |
| Stage D guard: accepts a complete configuration; refuses a missing record, a non-https origin, a path in the origin, a non-numeric client ID, an unknown resource and any AI switch. The workflow uploads the client secret only through standard input and only for Stage D. | G-8 |
