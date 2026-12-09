# NORTHSTAR 5.0.5.4 phase, Stage D delivery (application version 5.0.5.5)

**What this is.** The Stage D completion record. It covers the owner's "Master Stage D completion directive", Parts I–XII, verified against the code. Deployment, real-Canvas and iPad results are added as evidence once they exist.

**Why the version is 5.0.5.5.**
- The directive asked for an encryption preflight (Part II.B), and the iPad UX review found a touch-target defect (Part VI). Both are application-code changes.
- The permanent versioning policy (`docs/VERSIONING-POLICY.md` §1.1) gives any code change after a frozen version the next version. 5.0.5.4 (commit `adb9ced`) was frozen and qualified, so the release candidate is **5.0.5.5**.
- The Stage D configuration is unchanged: `apps/worker/wrangler.jsonc` is identical to `adb9ced`.
- Run 48205088266 (`adb9ced`) is superseded: the new push replaces its pending deploy job.

## 1. Part I: baseline

| Item | Value |
|---|---|
| Repository and branch | `s0ndvyr/NORTHSTAR-5.0`, `claude/northstar-5-0-1-impl-re525z`. No history rewritten, no force-push |
| 5.0.5.4 baseline | `adb9ced`. Qualified locally (26/26) and on GitHub (run 48205088266, qualification success). Preserved in history |
| 5.0.5.5 code commits | `42e9fd0` (encryption preflight), `14846f7` (touch targets). Everything else is unchanged from `adb9ced` |
| Stage D configuration | Unchanged: canvas mode, personal token, `https://nnps.instructure.com`, NSX-027 record, all 12 resources, AI off |

## 2. Part II: final security review

### A. Encryption key lifecycle

| # | Item | Implementation (file) | Evidence |
|---|---|---|---|
| 1 | Generation and provisioning | 32 random bytes generated on the runner and masked. Sent to `wrangler secret put` through standard input. Only when the secret is missing (`.github/workflows/northstar-505-deploy.yml`, step "Canvas token encryption key") | Deployment tests; PRODUCTION-APPROVAL-PACKET §2 |
| 2 | Detecting an existing key | `wrangler secret list --format json`, matched on the **name** only (values are never returned by Cloudflare) | Same |
| 3 | Preserved on later deployments | If the name exists, the step records `kept` and writes nothing | Same |
| 4 | AES-256-GCM with authenticated decryption | `sealCredential` / `openCredential` (`apps/web/server/bff/crypto.ts`): 96-bit random nonce, 128-bit tag, HKDF-SHA-256 key from the secret | Unit tests (tamper, nonce, tag, key id) |
| 5 | Bound to account and host | Additional authenticated data `nscred1\|<keyId>\|canvas-personal-token\|<account>\|<host>` | Adversarial tests |
| 6 | Previous key kept during rotation | `credentialKeysFromEnv` loads `G<n>` as current and `G<n-1>` as previous when present | Unit test "rotation opens the previous generation" |
| 7 | Re-encryption under the new key | On the next read, an envelope from the previous key is sealed again under the current key, saved, and audited `re-encrypted` | **New:** encryption-preflight test "during a rotation…" |
| 8 | Seeing which credentials still need the old key | **New (5.0.5.5):** the connection status reports `credential.keyGeneration`, read from the envelope's key id without decrypting. The Canvas page shows "Your saved token is still encrypted with key generation 1…" while that is so | Unit tests; parser tests |
| 9 | When an old key may be deleted | **Only when** the Canvas page (or status) shows the stored credential on the **current** generation (`keyGeneration` = current), **or** no credential is stored. NORTHSTAR has one account, so this single status covers every credential | — |
| 10 | Missing, malformed or unusable key | A missing or malformed key means the configuration does not load, so every Canvas route answers 503 with "Encryption is not ready…" and its recovery. A key that loads but fails the self-test is reported as not ready, and saving is refused (503 `encryption-unavailable`). A stored envelope that cannot be opened is marked `unreadable` and never sent | Worker tests (production configuration); unit tests; J121 |

**What each operation does to tokens and keys.**

The key is shared by every credential on the server, so **deleting a key is never part of credential cleanup.**

| Operation | What happens to the stored token | What happens to the key | Who does it |
|---|---|---|---|
| **Normal disconnect** | Canvas page › Disconnect deletes the row (`DELETE … WHERE account_id='owner'`), audited `deleted`. Then delete the token in Canvas, which revokes it | **Untouched** | Owner |
| **Account deletion** | **Not a feature.** The Worker has one fixed account, `owner`; there is no route that deletes it. Its credential is removed by Disconnect. Its owner sessions expire after 30 days or end at sign-out | Untouched | — |
| **Stage A rollback** | The row stays, unread, while Canvas is off. If it should go: Disconnect **before** rolling back, and delete the token in Canvas | Untouched | Owner, then Claude (configuration change), then owner approval |
| **Planned key rotation** | Re-encrypted under G(n+1) on its next sync | `G<n>` stays until the status shows the credential on G(n+1); only then is it deleted | Claude (configuration change), owner approval, owner deletes the old key in the dashboard |
| **Emergency (key compromise)** | Treat the token as exposed: delete it in Canvas first, then Disconnect | Rotate as above. Because the token is already revoked and disconnected, the old key protects nothing and may then be deleted at once | Owner, then Claude, then owner |

### B. Encryption preflight (new in 5.0.5.5)

**Before:** the Canvas page detected a missing or malformed key only indirectly ("Canvas not configured", with a technical reason). It never confirmed that encryption works.

**Now (`apps/web/server/bff/handler.ts` `encryptionStatus`, `crypto.ts` `credentialSelfTest`):**
- The signed-in connection status includes `encryption: { ready, keyGeneration, previousKey }`. `ready` is the result of a self-test:
  1. seal a random, throw-away 32-byte value with the configured key;
  2. open it again;
  3. compare it with the original;
  4. confirm that a different binding does **not** open it.
- The self-test makes no Canvas request and stores nothing. The probe value and the key never leave the function, and nothing is logged except `encryption-not-ready` when it fails.
- A pass is remembered for the configuration; a failure is checked again on the next request.
- The token panel shows **"Encryption ready · AES-256-GCM self-test passed on this server · key generation 1"** before any token is entered. If encryption is not ready it shows an alert, and the save button is disabled.
- The server also refuses a save (503 `encryption-unavailable`) before reading the body or contacting Canvas.
- A missing or malformed key gives the signed-in owner: "Encryption is not ready on this NORTHSTAR server (NORTHSTAR_CREDENTIAL_KEY_G1 …). No Canvas token can be saved; do not create one yet. Recovery: re-run the approved deployment, which creates a missing key."
  - The message names the secret, never its value.
  - It is kept under the client's 300-character limit. A first version was cut off by that limit; J121 found it.
- Signed-out visitors get only `owner-auth-required`.

**Tests (actual runs):**

| Test | What it covers | Result |
|---|---|---|
| `encryption-preflight.test.ts` | 10 tests | Passed |
| Negative control | Removing the save refusal fails the "cannot decrypt" test | Failed as expected |
| Worker tests, production Stage D configuration in the local Cloudflare runtime | With the key: `encryption.ready = true`, generation 1, no credential.<br>Without the key, with a 16-byte key, or with a non-base64url key: 503 with the message above, the value never appears, and the signed-out response is 401 | Passed |
| J117 | Checks the ready line in the browser | Passed |
| J121 | The not-ready message is shown with its recovery step and no token field; a self-test failure disables saving | Passed |

**Limit.** The post-deployment live checks do not sign in, so they cannot see this status. **The owner's first look at the Canvas page is the production check** (§8, step 6). A deployment that merely completed is **not** taken as proof that encryption is ready.

### C. Database schema and account cleanup

| Item | Finding |
|---|---|
| Schema | `CREATE TABLE canvas_credentials (account_id TEXT PRIMARY KEY, record TEXT NOT NULL, updated_at INTEGER NOT NULL)` |
| Primary key, uniqueness, one per account | `account_id` is the primary key, so it is unique. Writes are an upsert on it |
| Isolation | Every statement binds `account_id`. `get` re-checks the record's `accountId`. The AES-GCM binding stops a copied envelope from opening |
| Reading and updating | Read only inside the BFF. Updated on save or replace, on rotation (re-encryption), on revocation (envelope erased, `invalid`) and on decryption failure (`unreadable`) |
| Missing or damaged record | A missing row means "not connected". A row that does not parse, or names another account, is treated as absent. An envelope that cannot be opened is marked `unreadable` and never sent |
| Disconnect | Deletes the row; the read queue is cleared |
| "Remove all Canvas data" in the app | Also calls Disconnect when the connection is active. When the state is `invalid` or `unreadable`, the row stays until Disconnect or a new save replaces it. An `invalid` row holds no ciphertext |
| Account deletion | Not applicable (one fixed account, §A). **No foreign keys:** there is no other table to reference. Cleanup is by Disconnect in application code, and old owner sessions are removed when the owner signs in |
| Idempotency and rollback | Applied once by Wrangler's migration tracking. Additive only. Ignored by older code and by Stage A. Never dropped by any rollback |

**The migration was not changed.**

## 3. Part III: Canvas security gateway

Path: PWA → `/api/northstar/v1/*` (owner session, app header, same origin) → Worker → BFF handler → D1 (encrypted credential) → Canvas GETs.

| # | Requirement | How it is enforced (file) | Evidence |
|---|---|---|---|
| 1 | 12 GET-only paths | `CANVAS_ENDPOINTS` (`server/bff/canvas-allowlist.ts`); listed in PRODUCTION-APPROVAL-PACKET §5 | Allowlist unit tests; J120 |
| 2 | No write route | The only upstream calls are `GET` reads and the validation `GET` profile request. OAuth token calls are not reachable in personal-token mode | Adversarial unit test; J120 |
| 3 | No open proxy | URLs are built only from the fixed templates; path values are URL-encoded | Same |
| 4 | No method override or indirect write | Only `GET /provider/read` reads. Override headers and `_method` are ignored or refused | J120 |
| 5 | No unsafe redirect | `redirect: "manual"`; a 3xx answer gets 502 "not followed" | Unit tests |
| 6 | Host validation | The configured host must be https with no port or path; the host the owner types must equal it; the stored record must name the same host | Unit and Worker tests |
| 7 | Unknown query parameters | Anything other than resource, course, module, page, contexts, startDate, endDate and cursor gets 400 | Unit tests; J120 |
| 8 | Cursor signing and binding | The cursor is HMAC-signed and bound to the account and the read scope; a "next" link must keep the same origin and path | Unit tests |
| 9 | Rate limits and safe retries | Worker: 600 requests per 10 min per session; 10 token saves per hour; 5 failed validations per 15 min; 5 sign-in failures per 15 min per client and 30 per hour overall. Sync: at most 3 attempts with exponential backoff and jitter, Retry-After honoured; 401, 403 and validation errors are never retried | Worker and sync tests |
| 10 | Account isolation | §2.C; one read queue per account | Adversarial tests |
| 11 | Sessions and reauthentication | PBKDF2 passphrase hash. `HttpOnly` `Secure` cookie holding a random 256-bit token; D1 stores only its hash; 30 days. Saving a token needs a sign-in less than 15 minutes old | J117, J118 |
| 12 | CSRF | App header plus same-origin checks on every state-changing route; `SameSite=Lax`; no CORS | Worker tests; live check A-4d/A-4e |
| 13 | Service-worker cache | `public/sw.js` returns early for every `/api/` request: nothing from the API is cached | J119 (Cache Storage searched) |
| 14 | AI requests | The AI modules import nothing that touches credentials (Worker test); AI is off (`/ai/respond` → 503) | J119; Worker test |
| 15 | Safe error messages | Messages are NORTHSTAR's own; Canvas response bodies are not echoed; `redact()` strips token-shaped text from diagnostics | J119 |
| 16 | Audit log | Events and outcomes only (`connected`, `deleted`, `decrypt-failed:<reason>`, `re-encrypted`…), never a token or key; readable only by the owner | J119 |

**The token itself can do more than NORTHSTAR does.** The gateway above is what keeps NORTHSTAR read-only, whatever the token's own permissions. The owner never shares the token with Claude, GitHub, ChatGPT or any other tool.

## 4. Part IV: academic integration (12 resources)

"Real Canvas verified" is **No** for every row until the owner connects (§8).

| Feature | Canvas endpoint (GET) | NORTHSTAR destination | Sync | Error or unavailable behaviour | Implemented | Tested (simulated) | Real Canvas |
|---|---|---|---|---|---|---|---|
| Identity | `/api/v1/users/self/profile` | Canvas page (validates the token) | On save | 401 → "Canvas did not accept this token" | Yes | Yes | No |
| Courses | `/api/v1/courses` | Courses, dashboard, filters | Every sync | 403 → scope "Not permitted"; others keep working | Yes | Yes | No |
| Enrollments, current grade | `/api/v1/users/self/enrollments` | Gradebook "Current" (CANVAS) | Every sync | Same | Yes | Yes | No |
| Assignment groups | `…/courses/:id/assignment_groups` | Assignment grouping and weights | Per course | Same | Yes | Yes | No |
| Assignments, details, due dates | `…/courses/:id/assignments` | Assignments, detail, calendar, workload; "Open in Canvas" link | Per course | Same | Yes | Yes | No |
| Own submission status, grades, feedback, rubric | `…/students/submissions?student_ids[]=self` | Submitted/graded labels, score, comments, rubric (read-only) | Per course | Same | Yes | Yes | No |
| Calendar events | `/api/v1/calendar_events` | Calendar, beside personal events | Date window | Same | Yes | Yes | No |
| Modules, module items | `…/modules`, `…/modules/:id/items` | Course content, resources | Per course | Same | Yes | Yes | No |
| Pages, page body | `…/pages`, `…/pages/:url` | Course content (sanitized, at most 20,000 characters) | Per course / on demand | Same | Yes | Yes | No |
| Files (metadata) | `…/courses/:id/files` | Resource library; opens in Canvas | Per course | 403 is common (instructors often hide Files): shown as "Not permitted" | Yes | Yes (the simulated 403 is deliberate) | No |
| Announcements, discussions | none | Link-only | — | — | **Deferred (D-503-01)** | n/a | n/a |
| Quizzes, submitting, grading, editing | none | none | — | — | **Excluded** (NS-SCOPE-001) | n/a | n/a |

Canvas stays authoritative for course content, assignment details, grades, feedback and submission status. NORTHSTAR shows them read-only with their source, and keeps the owner's own overlays (personal deadlines, notes, status) separately.

## 5. Part V: synchronization and data integrity

The defaults are verified in code and unchanged:

| Default | Value | Where |
|---|---|---|
| Freshness | Current ≤ 6 h; aging ≤ 24 h; stale after that | `provider-store.ts` `FRESHNESS_POLICY` |
| Automatic refresh | Every 30 min (choices: off, 15, 30, 60, 180) | `provider-store.ts` |
| History | 400 records | `MAX_HISTORY` |
| Sync runs kept | 30 | `MAX_RUNS` |
| Session length | 30 days | Worker and BFF |
| Longest stored text | 20,000 characters | `MAX_PROVIDER_TEXT_CHARS` |

**How freshness moves** (`freshnessForAge`, `scopeFreshness`):
- **current** while the scope's last *successful* commit is at most 6 h old;
- **aging** from more than 6 h up to 24 h;
- **stale** after 24 h, **or at once** when the connection is not "connected" (for example a revoked token);
- **unknown** before a scope's first success;
- **unavailable** for a record Canvas no longer returns. It is kept as history and labelled "No longer returned by Canvas".

The source notes and the sync indicator show these labels.

**The sync engine** (`provider-sync.ts`):
- One request at a time.
- Pagination through signed cursors, checkpointed after each page; an interrupted read resumes from its checkpoint.
- A collection is committed only when its last page has been validated.
- Failures are isolated per scope; partial runs are recorded as partial and can be resumed.
- Deduplication by provider identity.
- A 60-second lease prevents two tabs from syncing at once and is recovered after a crash.
- Run history records scopes, pages, records accepted and rejected, and errors.
- Refresh: manual ("Refresh now"), and automatic when the page is open or visible and the data is older than the setting.

## 6. Part VI: user experience review

**What was checked.** The built 5.0.5.5 app, served by the Worker in the local runtime (personal-token mode, simulated tenant), driven at the **iPad Pro 11-inch** size (Playwright device profile):
- signed in;
- connected the synthetic token;
- synced;
- opened the Overview, Courses, Calendar, Assignments, Gradebook, Resources, Settings and Canvas pages.

**Result:**
- no page errors and no horizontal overflow;
- two console entries, both expected: a 401 before sign-in, and a deliberate simulated 403 on one course's files.

**Defect found and fixed (`14846f7`).**
- The "Open in Canvas" source links, which route to the real Canvas page for an assignment, grade or resource, had a touch target about 10 px tall.
- An invisible hit area now makes it at least 44 px, with no change to layout or type.
- J117 checks it; the check fails without the fix.

**Observed, not changed (approved design; not Stage D):**
- Filter selects and search fields sit in 37 px-tall labelled controls.
- A fresh browser opens the **demo workspace** ("LOCAL DEMO DATA" in the top bar). Settings › Workspace › **Start my personal workspace** archives the demo and starts an empty personal workspace (Addendum §10). The owner should do this before connecting Canvas, so real Canvas data is never shown beside demo data (§8, step 4).

**Not claimed.** This was an emulated viewport in Chromium, not Safari on a physical iPad. Physical verification is the owner's (§9).

## 7. Part VII: AI and privacy

- **AI stays off:** every AI variable in `wrangler.jsonc` is empty, and live inference needs an owner-recorded $0 verification that does not exist. `/ai/respond` answers 503.
- **Nothing in the AI path can reach the credential:** the AI modules import nothing that touches credentials or keys (Worker test), and the server's AI context never includes them.
- **The boundary:**
  - Canvas data is read-only, stored in the browser's IndexedDB, and shown with its source.
  - NORTHSTAR data (overlays, notes, plans) is the owner's own.
  - AI context, when AI is ever enabled, is limited to what the owner explicitly selects (Addendum §7). It never includes tokens, keys, cookies or secrets.
- Connecting Canvas does not enable AI.

## 8. Parts VIII–X: deployment, access and the real connection

| Item | Value |
|---|---|
| Production URL | **https://northstar-505.s0ndvyr.workers.dev**. Worker `northstar-505`, D1 `northstar-505`, GitHub environment `northstar-505`, on workers.dev only (no custom domain). This is the live deployment. Every NORTHSTAR 5 build labels itself "Preview" in the app (`buildBadgeLabel`, fixed channel `development-preview`); that label is not a separate preview environment |
| Deployed | **5.0.5.5, commit `953484d`**, by run **48291180353**, attempt 4, which finished at 2026-12-09 16:43Z (§8.2) |
| Migration | `0001`, `0002`, **`0003_canvas_credentials` applied** by the run with owner approval; nothing remains pending |
| Encryption key | `NORTHSTAR_CREDENTIAL_KEY_G1` **created** by the run (random, never displayed, held only as a Worker secret) |
| Old runs | 48099679236 (5.0.5.3) completed earlier and must not be re-run. 48131156620 and 48205088266 were cancelled by GitHub |

### 8.1 Failed deployment, 2026-12-09 (run 48291180353, attempt 2)

**What the log shows (job 148328004776, step 11):**
- The step's environment had `NORTHSTAR_D1_MIGRATION_APPROVAL:` set to an empty value. GitHub variables are not masked, so a set value would have been printed.
- `wrangler d1 migrations list DB --remote` read D1 `northstar-505`, the database in `wrangler.jsonc`, and listed one migration to apply: `0003_canvas_credentials.sql`.
- The guard stopped the job: "The deployed database needs the additive migration(s) 0003_canvas_credentials … set NORTHSTAR_D1_MIGRATION_APPROVAL to exactly "0003_canvas_credentials", then re-run this workflow. Nothing was deployed."

**Cause:** GitHub had no non-empty Actions *variable* with that exact name visible to the `northstar-505` environment (or to the repository) when the job ran. The workflow reads it correctly (`${{ vars.NORTHSTAR_D1_MIGRATION_APPROVAL }}` in the job that uses `environment: northstar-505`). The database binding and the migration list were correct. **It is not a workflow defect, and no code changed.**

The likely reasons are one of:
- it was not created;
- it was created as a **secret** rather than a variable;
- it was created in another environment;
- it was created after 15:37Z.

The session's GitHub access cannot read environment settings, so which one it was is not known.

**What changed in production:**
- During this run, nothing: the migration, key, deploy and secret steps were all skipped.
- Earlier, run 48099679236 did change production at 15:20Z. It deployed 5.0.5.3 (Stage A), kept `NORTHSTAR_BFF_SECRET`, set the owner sign-in hash from the environment secret, and passed its live checks. Other Workers were unchanged.
- No encryption key exists yet; 5.0.5.3 has no key step.

This failure was resolved: the owner set the variable and re-ran the job (§8.2).

### 8.2 Deployment of 5.0.5.5 (run 48291180353, attempt 4, job 148475774357)

**Run report:** all 19 working steps succeeded.
- 0003 applied; nothing remains pending.
- Encryption key created.
- `NORTHSTAR_BFF_SECRET` kept.
- Owner sign-in hash set from the environment secret.
- Live health `{"worker":"northstar-505","version":"5.0.5.5","ok":true}`.
- App shell, assets, manifest and deep links served.
- Security headers present; no CORS.
- Signed-out API returns 401; a request without the app header returns 403.
- D1 binding answers; a wrong passphrase is refused.
- Other Workers unchanged: ipad-northstar-hub, northstar, northstar-2-0, northstar-5-0, northstar-bridge.

**Claude's own checks afterwards** (read-only, no sign-in, 2026-12-09 ~16:50Z):

| Check | Result |
|---|---|
| Health | `5.0.5.5`, ok |
| Deployed bundle | `index-DiXu9azk.js`, 807,938 bytes. It contains version `5.0.5.5`, commit `953484d5af45f2a9e3249233b835352e0a9c06b5`, the personal-token panel ("Connect with a personal access token", "Check and save token") and the encryption-ready text. It contains no Canvas host: the server supplies the host after sign-in |
| Service worker | Shell cache `northstar-shell-5.0.5.5-953484d-…`; `sw.js` returns early for every `/api/` request |
| Headers | HSTS, `x-frame-options: DENY`, `nosniff`, `referrer-policy: no-referrer`, CSP `frame-ancestors 'none'` |
| Gateway, signed out | `provider/read` with GET, POST, PUT, PATCH or DELETE, a method-override header, a cross-site POST to `provider/credential`, or a proxy-shaped path → all **401** `owner-auth-required`. A cross-origin OPTIONS gets 401 and no `Access-Control-Allow-*` header |
| Pages, emulated iPad Pro 11 (Chromium) | Overview, Courses, Calendar, Assignments, Gradebook, Resources, Settings and Canvas each render their heading, with no horizontal overflow and **no page errors**. The only console entry is the expected 401 from `/connection` before sign-in |
| Canvas page, signed out | "Not configured · NORTHSTAR server · owner sign-in required", with the Owner passphrase sign-in |
| Browser storage | localStorage holds only `northstar-5-academic-demo-v1` and `northstar-theme` |

**What only a signed-in owner can see:**
- The production encryption self-test result: the "Encryption ready" line, step 3 below. Without signing in, a working key and a missing key both answer 401.
- The configured host `https://nnps.instructure.com`.
- The allowlist behaviour against the live Worker.

The deployed commit is the one qualified with J117–J121 and the adversarial tests. Claude does not hold the owner passphrase and did not sign in.

**Owner steps, in order:**

1. **On the iPad, in Safari:**
   1. open `https://northstar-505.s0ndvyr.workers.dev`;
   2. the top bar shows **PREVIEW · 5.0.5.5 · 953484d** (the sidebar shows 5.0.5.5 under NORTHSTAR);
   3. Settings › Workspace › **Start my personal workspace**;
   4. Share › **Add to Home Screen**, then open NORTHSTAR from the Home Screen.
2. Open Settings › Canvas (`/integrations/canvas`) and sign in with your owner passphrase.
3. **Check before creating any token:** the token panel must show **"Encryption ready · AES-256-GCM self-test passed on this server · key generation 1"**. If it says encryption is not ready, stop and tell Claude the exact text.
4. **Separate connection approval.** In Canvas (Safari): Account › Settings › Approved Integrations › New Access Token. Purpose "NORTHSTAR", with an expiry date.
5. **Within 15 minutes of signing in,** in NORTHSTAR's Canvas page:
   1. Canvas address: `nnps.instructure.com`;
   2. paste the token only into "Personal access token";
   3. press **Check and save token**.

   If asked to sign in again, do so and paste it again.
6. **Verify success:**
   - the message reads "…saved encrypted on this server. Synchronizing.";
   - the heading reads **"Connected with your personal token"**, with "saved … · last checked …";
   - the sync finishes ("Synced" in the top bar);
   - reload the page: the token field is empty.
7. Check the real data (§10) and the iPad checklist (§9). Report the results, **never the token**.

## 9. Part XI: iPad acceptance checklist (owner, physical device)

Answer each item yes or no, with a note.

1. NORTHSTAR opens in Safari and from the Home Screen (full screen, midnight theme).
2. Owner sign-in works. A wrong passphrase is refused.
3. Overview renders, with no blank or overlapping cards; editing the dashboard works by finger.
4. Sidebar navigation: every workspace opens; back and forward work.
5. Courses: select a course and its detail opens with real course names.
6. Calendar: change view, tap an event, scroll weeks; Canvas events appear beside personal ones.
7. Assignments: open one; "Open in Canvas" goes to the right Canvas page; personal status changes are kept.
8. Gradebook: grades and feedback match Canvas.
9. Resources: modules, pages and files appear; a file opens in Canvas.
10. Canvas page: shows encryption ready, connected, sync times and freshness.
11. Layout in portrait and landscape: nothing is cut off, and there is no sideways scrolling.
12. Touch and Apple Pencil: buttons and links respond on the first tap.
13. Scrolling is smooth on long lists.
14. Reduce Motion (iPad Settings › Accessibility › Motion): page transitions are reduced.
15. Offline (airplane mode): cached data shows and refresh waits.

**How to report a problem.** Give the checklist number, the page, what you did, what you saw, and a screenshot. **Never** include a screenshot of the token field while it holds a token, and never include the passphrase or the token.

## 10. Real Canvas verification (after connection)

| Check | How |
|---|---|
| Connection | The Canvas page heading and the status line |
| Courses, assignments, calendar events, grades and feedback, resources | Compare a sample in each workspace with Canvas |
| Sync time and freshness | Source notes say "Current"; the Canvas page shows the last run |
| Pagination | A course with more than 50 assignments or files shows all of them, and the run counts more than one page |
| Recovery after reload | Reload: data stays; connected stays |
| Token not in the browser | After saving, the field is empty; nothing token-like appears anywhere |
| Disconnect and revocation | Disconnect deletes it in NORTHSTAR; then delete the token in Canvas; the page shows not connected |

**Resources the school's Canvas withholds** (for example Files with 403) are reported as "Not permitted", never replaced with demo data.

## 11. Status matrix (Part XII)

| Item | Implemented | Locally tested | GitHub qualified | Security qualified | Deployed | Browser verified (local) | Real Canvas verified | Physical iPad verified |
|---|---|---|---|---|---|---|---|---|
| Personal-token connection (5.0.5.4) | Yes | Yes | Yes (48291180353) | Yes (J117–J121, adversarial) | **Yes (5.0.5.5, 953484d)** | Yes | **No** | **No** |
| Encryption preflight (5.0.5.5) | Yes | Yes | Yes (48291180353) | Yes | **Yes** (key created; self-test result visible to the owner) | Yes | **No** (owner step 6 is the production check) | **No** |
| Touch target fix (5.0.5.5) | Yes | Yes | Yes (48291180353) | n/a | **Yes** | Yes (emulated) | n/a | **No** |
| 12 read-only resources | Yes | Yes | Yes (48291180353) | Yes | **Yes** | Yes (simulated) | **No** | **No** |

**2026-12-09, real connection attempt on 5.0.5.5:** encryption ready; Canvas answered the profile check with 403 and nothing was saved. This is a validation defect, fixed in **5.0.5.6** (DEFECT-5.0.5.6-PROFILE-403.md). The owner retries only after 5.0.5.6 is deployed.

**5.0.5.4 / Stage D cannot formally close** until real-Canvas verification and the physical iPad checklist are done and recorded.
