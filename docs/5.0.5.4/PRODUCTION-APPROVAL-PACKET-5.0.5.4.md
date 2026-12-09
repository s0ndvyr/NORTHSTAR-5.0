# NORTHSTAR 5.0.5.4 Stage D: production approval packet

> **Superseded in part (2026-12-09).** The release candidate is now application version **5.0.5.5** (encryption preflight and a touch-target fix). The run to approve is the 5.0.5.5 run, not 48205088266, and a missing or unusable key is now reported on the Canvas page before any token is created. Current owner steps: STAGE-D-DELIVERY-5.0.5.5.md §8. Everything else here still holds.

**Prepared:** 2026-12-09, from the code at the qualified commit `adb9cedcff755801cf82eec2ee22195a6ffd3181` and from GitHub's run records.

**Read-only preparation.** Nothing was deployed, approved, rejected or cancelled while preparing this packet. No migration was applied, no variable was set and no token was used.

**File references** are to that commit.

## 1. Migration 0003 (`apps/worker/migrations/0003_canvas_credentials.sql`)

```sql
CREATE TABLE canvas_credentials (
  account_id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
```

### Schema

| Property | Value |
|---|---|
| Primary key | `account_id`. SQLite enforces it as unique, so there is one row per account |
| Foreign keys | None. The Worker has a single account, the constant `"owner"` (`OWNER_ACCOUNT_ID`, `apps/worker/src/d1-credential-store.ts`). Owner sessions are not linked by key |
| Other uniqueness | None needed. Writes are an upsert on the key: `INSERT … ON CONFLICT (account_id) DO UPDATE` |
| Indexes | Only the primary key's automatic index. Every query is `WHERE account_id = ?` |

### Account isolation

1. **Every query is bound to the account.** All three statements (`SELECT`, upsert, `DELETE`) bind `account_id`.
2. **`get` re-checks the account.** It also checks that the stored JSON's `accountId` equals the requested account; otherwise it returns `null`.
3. **The ciphertext is bound to its account and host.** The envelope's AES-GCM additional data is `"nscred1|<keyId>|canvas-personal-token|<accountId>|<tenantOrigin>"`. A record copied to another account, or presented for another Canvas host, fails authentication and does not decrypt.
4. **Reads use the stored host, not the configured one.** If the configured host changes, a read refuses before decrypting: "The saved token belongs to a different Canvas address".

### What a row contains

`record` is JSON (`CanvasCredentialRecord`, `apps/web/server/bff/credential-store.ts`):

| Field | Content |
|---|---|
| `accountId` | The account the row belongs to |
| `tenantOrigin` | The Canvas host the token was validated against |
| `envelope` | The encrypted token, or `null` |
| `user` | `{ externalId, name }` from the owner's own Canvas profile, in plaintext |
| `savedAt`, `validatedAt` | When the token was saved and last validated |
| `state` | `active`, `invalid` or `unreadable` |
| `stateChangedAt` | When the state last changed |

**The token is never in plaintext.**

### How a token is encrypted before storage

This is `POST /api/northstar/v1/bff/credential`. The Worker (`apps/worker/src/index.ts`) checks, before the BFF handler runs:
- an owner session;
- the app header and same-origin signals;
- that the session is less than 15 minutes old;
- the rate limit (10 per hour).

The BFF handler (`apps/web/server/bff/handler.ts` `saveCredential`) then:

1. Checks that the NSX-027 gate is open.
2. Checks the JSON body (at most 4 KiB).
3. Normalizes the host and requires it to equal the configured Canvas host.
4. Checks the token's format (`[A-Za-z0-9~._-]{20,256}`).
5. Applies a failure limit: 5 failed validations per 15 minutes.
6. Validates the token with exactly one Canvas request: `GET https://nnps.instructure.com/api/v1/users/self/profile` with `Authorization: Bearer …` and `redirect: "manual"`. It accepts only a 2xx response with a numeric profile `id`.
7. Encrypts the token with `sealCredential(ring, token, "canvas-personal-token|owner|https://nnps.instructure.com")` (`apps/web/server/bff/crypto.ts`):
   - AES-256-GCM, a 96-bit random nonce and a 128-bit tag;
   - the key is derived by HKDF-SHA-256 (salt `northstar-credential-v1`, info `canvas-personal-token-aes-gcm`) from the Worker secret `NORTHSTAR_CREDENTIAL_KEY_G<n>`;
   - the envelope is `nscred1.<keyId>.<nonce>.<ciphertext+tag>`. `keyId` is a separate HKDF output that identifies the key generation without revealing the key.
8. Upserts the record and audits `connected` or `replaced`.
9. Returns the connection status. **The response never contains the token.**

### How a token is read and decrypted

This happens in `tokenAuth().credential()`, only inside the BFF, for one Canvas read at a time:

1. Load the row.
2. Refuse unless `state` is `active`, an envelope is present, and `tenantOrigin` equals the configured host.
3. `openCredential` runs these checks in order:
   - envelope format and length;
   - `keyId` matches the current or the previous key generation;
   - nonce and ciphertext sizes;
   - AES-GCM decryption with the same additional data.
4. If the envelope was sealed with the previous generation, it is sealed again under the current key, saved, and audited `re-encrypted`.
5. The plaintext is used only as the `Authorization` header of one GET to an allowlisted path on the tenant host, with `redirect: "manual"`.

### When encryption or decryption fails (fail closed)

| Failure | Behaviour |
|---|---|
| Encryption key secret missing, not base64url, or shorter than 32 bytes | The Canvas configuration does not load. **Every** Canvas route answers 503 `bridge-unavailable` with the reason, for example "NORTHSTAR_CREDENTIAL_KEY_G1 is required in personal-token mode". Nothing is read or written and no Canvas request is made. The Canvas page shows Canvas as unavailable |
| Decryption fails (`malformed`, `unknown-key` or `authentication-failed`) | The row is set to `unreadable` (the envelope is kept for diagnosis) and audited `decrypt-failed:<reason>`. The read answers 401 "The saved Canvas token could not be decrypted; connect again". **No Canvas request is made** |
| Canvas answers 401 to a read (token revoked or expired) | The envelope is **erased** (`envelope = null`, `state = "invalid"`) and audited `revoked-detected`. It is never retried |
| A row that does not parse as JSON, or belongs to a different account | Treated as absent |
| Encryption fails while saving | An exception, so nothing is stored. The request fails, and the token is not kept anywhere: it existed only in that request |

### Additive, and safe to leave in place after rollback

**Additive.** The migration is one `CREATE TABLE`. `scripts/d1-migration-plan.mjs` re-checks this in the deploy job and refuses any of DROP, ALTER, DELETE, UPDATE, INSERT, REPLACE, PRAGMA, ATTACH, DETACH, VACUUM, TRIGGER, REINDEX and TRUNCATE.

**Safe to leave in place.** Code earlier than 5.0.5.4 (5.0.5.2, 5.0.5.3), and Stage A of any version, never reads the table.

### Deleting the stored credential and revoking the token

| Step | How | Effect |
|---|---|---|
| 1. Disconnect in NORTHSTAR (while Stage D is live) | Canvas page › Disconnect. This sends `POST /bff/disconnect`: owner session, app header, same origin | `DELETE FROM canvas_credentials WHERE account_id = 'owner'`. The account's read queue is cleared and audited `deleted`. The answer carries `revocation: "deleted"` and tells you to delete the token in Canvas |
| 2. Revoke in Canvas (always) | In Canvas: Account › Settings › Approved Integrations, then delete the NORTHSTAR token | The token stops working everywhere. NORTHSTAR cannot do this for you (known limitation L-3) |
| If Stage D is no longer live (after rollback) | 1. Do step 2 first: this alone makes the ciphertext useless.<br>2. Then either delete the secret `NORTHSTAR_CREDENTIAL_KEY_G<n>` in the Cloudflare dashboard (the ciphertext can then never be decrypted),<br>3. or remove the row with `wrangler d1 execute DB --remote --command "DELETE FROM canvas_credentials WHERE account_id='owner'"`. This is a destructive production database operation and is done only on your explicit instruction | The row or the key is gone |

## 2. Encryption key provisioning (`.github/workflows/northstar-505-deploy.yml`)

### The step, exactly as committed

It runs only when the deployment guard reports Stage D with personal-token authentication. It runs before `wrangler deploy`.

```yaml
- name: Canvas token encryption key (Stage D personal-token only; created once if missing; never displayed)
  id: credential-key
  if: steps.guard.outputs.stage == 'D' && steps.guard.outputs.canvas_auth == 'personal-token'
  env:
    CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
    CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
    KEY_NAME: ${{ steps.guard.outputs.credential_key }}
  run: |
    [[ "$KEY_NAME" =~ ^NORTHSTAR_CREDENTIAL_KEY_G[1-9][0-9]?$ ]] || { echo "::error title=Deployment refused::Unexpected credential key name."; exit 1; }
    names="$(npx wrangler secret list --format json | node -e '…prints the secret NAMES only…')"
    if [[ " $names " == *" $KEY_NAME "* ]]; then
      echo "$KEY_NAME is already set; kept."
      echo "CREDENTIAL_KEY_ACTION=kept" >> "$GITHUB_ENV"
    else
      key="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))')"
      echo "::add-mask::$key"
      printf '%s' "$key" | npx wrangler secret put "$KEY_NAME"
      unset key
      echo "$KEY_NAME created (random, not displayed)."
      echo "CREDENTIAL_KEY_ACTION=created" >> "$GITHUB_ENV"
    fi
```

| Question | Answer from the logic |
|---|---|
| Which name is used? | `scripts/deploy-guard.mjs` writes `credential_key=NORTHSTAR_CREDENTIAL_KEY_G<generation>` to the step outputs. The generation comes from `NORTHSTAR_CREDENTIAL_KEY_GENERATION`: empty means 1, otherwise 1–99. The step refuses any other name |
| How is the key generated? | 32 bytes from Node's CSPRNG (`crypto.randomBytes`), base64url. The value lives only in a shell variable on the runner |
| How does the step know whether the key exists? | `wrangler secret list --format json` returns secret **names** (Cloudflare never returns values). It matches the exact name |
| Do repeated deployments keep the key? | Yes. If the name exists, the step does nothing but record `kept`; the value is never overwritten. For Stage D today `NORTHSTAR_CREDENTIAL_KEY_G1` does not exist, so the first deployment creates it and every later one keeps it |
| What if creating the key fails? | The shell runs with `-e`. A failing `wrangler secret put` fails the step, and **the job stops before "Deploy the Worker"**. Stage D code is never uploaded without its key |

### Rotation without losing the stored token

Implemented in `credentialKeysFromEnv` (`apps/web/server/bff/config.ts`) and `openCredential`:

1. Raise `NORTHSTAR_CREDENTIAL_KEY_GENERATION` in `apps/worker/wrangler.jsonc`, for example to `"2"`. This is a code change: it needs a new version, qualification and your approval.
2. Deploy. The step creates `NORTHSTAR_CREDENTIAL_KEY_G2`. `G1` is **not touched**.
3. The Worker builds its keyring:
   - current key = `G2`;
   - previous key = `G1`, if that secret still exists.
4. On the next Canvas read, the envelope's `keyId` matches `G1`, so it opens with `G1`. The record is then sealed again under `G2` and audited `re-encrypted`.
5. After at least one successful Canvas sync on the new deployment, delete `G1` in the Cloudflare dashboard. That sync re-encrypts the record under `G2`; the audit log records `re-encrypted`, but the log is readable only through the Worker API, not in the app.

**Limits:**
- Only the immediately previous generation is kept. Going from 1 straight to 3 makes a G1 envelope `unknown-key` (unreadable; save the token again).
- Deleting `G1` before step 4 has the same effect.

### Missing or invalid key at run time

See §1, "When encryption or decryption fails":
- a missing or invalid **current** key makes every Canvas route 503;
- a key that cannot open the stored envelope makes the record `unreadable`.

In both cases no Canvas request is made and nothing is lost except the need to save the token again.

**The post-deploy live checks do not sign in, so they cannot see this state.** Your first look at the Canvas page does (Decision C, step 2).

### Never printed

- The value is captured with `$(…)`. It is masked with `::add-mask::`, which GitHub does not echo, before any command that could print it.
- It reaches `wrangler secret put` only on standard input.
- `wrangler secret put` prints only a success line with the **name**.
- No `set -x` or `xtrace` is used anywhere in the workflow.
- The value is never written to `GITHUB_ENV`, `GITHUB_OUTPUT` or a file. Only the action `created` or `kept` is recorded.
- The deploy job uploads **no artifacts**. Its report folder is in `$RUNNER_TEMP`, and the owner report (`deploy-summary.mjs`) prints step outcomes and the action.
- The key is never in D1, GitHub secrets or variables, or the repository.

## 3. Rollback and recovery

The deploy job runs in this order:

1. guard;
2. snapshot of the account's Workers;
3. **read-only D1 check**;
4. **migration apply** (only if approved and additive);
5. **credential key**;
6. **`wrangler deploy`**;
7. server secret (kept);
8. owner passphrase (only if the environment secret is present);
9. **live checks**;
10. confirm no other Worker changed;
11. owner report.

| Failure point | Production state | What to do |
|---|---|---|
| **Before the migration** (steps 1–3: guard, snapshot, D1 check, including "approval not set") | Unchanged: 5.0.5.2, Stage A | Fix the cause (for example set the approval variable), then re-run the failed job. It asks for approval again |
| **After the migration, before the Worker deploys** (step 4 or 5 fails, or step 6 fails before upload) | Still 5.0.5.2. The new empty table exists and 5.0.5.2 ignores it. `G1` may exist; a secret upload also produces a new Worker version with the 5.0.5.2 code and nothing more | Re-run the job. The D1 check now finds "No migrations to apply", so the apply step is skipped. The key step reports `kept` if `G1` was created. The approval variable can stay: it only ever approves exactly the pending set, which is now empty |
| **After the Worker deploys** (step 7, 8, 9 or 10 fails) | 5.0.5.4 Stage D is live. The job is marked failed; the report shows which check failed | Decide from the report: fix and re-deploy, or roll back (next row) |
| **Rollback to Stage A** (preferred) | — | 1. If a token was saved, Disconnect it in NORTHSTAR and delete it in Canvas first.<br>2. Claude sets `NORTHSTAR_BFF_MODE` to `"off"` and the other Canvas values to `""` on the branch. This is a qualified configuration (deployment test "Stage A stays a valid configuration to return to"). It is a code change: a new version, qualification and your approval.<br>3. Re-run the deploy and approve it |
| **Fast rollback** | — | Cloudflare dashboard › Workers & Pages › `northstar-505` › Deployments › the previous 5.0.5.2 version › Rollback. Fast, but the running code then differs from the branch, so follow it with the Stage A rollback above |
| **Encrypted credentials after rollback** | They **stay in D1**. No rollback deletes them, and nothing at Stage A or in older code reads them | To disable or erase them: delete the token in Canvas (it becomes useless); then delete the `G<n>` secret (it can never be decrypted again), or remove the row (§1; destructive, only on your instruction) |
| **Key provisioning fails** | Not deployed (the job stops before step 6) | 1. Read the step error (usually Cloudflare API access).<br>2. Fix it and re-run.<br>3. If a malformed `G1` was ever set by hand, the step keeps it, and the Canvas page shows 503 with the reason. Delete that secret in the dashboard and re-run: a correct `G1` is created. No stored token exists yet, so nothing is lost. If one did exist, save it again |

## 4. Deployment runs (read from GitHub on 2026-12-09)

All three runs: repository `s0ndvyr/NORTHSTAR-5.0`, workflow `.github/workflows/northstar-505-deploy.yml`, event `push`, branch `claude/northstar-5-0-1-impl-re525z`, attempt 1.

| Run | Commit | Code it would deploy | Qualification | Deploy job |
|---|---|---|---|---|
| **48099679236** | `03255746af2a42f7e80ccd8b64c8fbf2e05cbe53` (2026-12-08 15:56Z) | **5.0.5.3, Stage A** (`NORTHSTAR_BFF_MODE` `"off"`) | success | **waiting** for review (environment `northstar-505`, reviewer `s0ndvyr`). It holds the concurrency group |
| **48131156620** | `ce40948ec66e6bc6faf3eb26e2997c33156d93ff` | 5.0.5.4, Stage A | success | **cancelled** by GitHub on 2026-12-09 01:44Z, when the newer run queued (a pending job is replaced by a newer pending one). Nothing deployed |
| **48205088266** | `adb9cedcff755801cf82eec2ee22195a6ffd3181` (2026-12-09 01:28Z) | **5.0.5.4, Stage D** (the qualified candidate) | **success** (01:28:15Z → 01:44:33Z). Approval-gate job: success | **pending**: queued behind 48099679236 |

**What the branch head contains.** It is `1a93b90` and later documentation commits. They differ from `adb9ced` only under `docs/`, which triggers neither the deploy workflow nor the qualification workflow. Run 48205088266 checks out and deploys exactly `adb9ced` ("Check out exactly the commit under qualification").

**How rejecting 48099679236 moves the queue.**
- The deploy job uses `concurrency: { group: northstar-505-deployment, cancel-in-progress: false }`. A job waiting for review counts as running in its group, so 48099679236 holds the group and 48205088266's deploy job stays pending.
- When you **reject** 48099679236:
  - its deploy job ends without running any step, so nothing deploys;
  - the group is released;
  - 48205088266's deploy job starts and immediately stops at the environment's protection rule, showing **Waiting for review**;
  - it does nothing until you approve it.
- **If 48099679236 were approved instead,** it would deploy 5.0.5.3 Stage A, replacing 5.0.5.2. Canvas stays off and nothing is lost, but it is not wanted. 48205088266 would then move to waiting.
- **Keep the queue stable until approval.** A new push that touches `apps/web/**`, `apps/worker/**` or the workflow files would start a newer run, and GitHub would replace (cancel) the pending deploy job of 48205088266. Documentation pushes do not.

## 5. Security confirmation (code at `adb9ced`; tests J117–J120 and the adversarial unit test)

### The 12 GET-only paths

`CANVAS_ENDPOINTS`, `apps/web/server/bff/canvas-allowlist.ts`. Host: `https://nnps.instructure.com`.

| # | Resource | Path |
|---|---|---|
| 1 | profile | `/api/v1/users/self/profile` |
| 2 | courses | `/api/v1/courses` |
| 3 | enrollments | `/api/v1/users/self/enrollments` |
| 4 | assignment-groups | `/api/v1/courses/:course/assignment_groups` |
| 5 | assignments | `/api/v1/courses/:course/assignments` |
| 6 | submissions (own, read-only) | `/api/v1/courses/:course/students/submissions?student_ids[]=self` |
| 7 | modules | `/api/v1/courses/:course/modules` |
| 8 | module-items | `/api/v1/courses/:course/modules/:module/items` |
| 9 | pages | `/api/v1/courses/:course/pages` |
| 10 | page-body | `/api/v1/courses/:course/pages/:page` |
| 11 | files (metadata) | `/api/v1/courses/:course/files` |
| 12 | calendar-events | `/api/v1/calendar_events` |

### No write route and no open proxy

- **The only Canvas-calling routes in personal-token mode** are:
  - `GET /provider/read`, which builds the URL from the table above;
  - the one validation GET in `POST /credential`.
- **The read route accepts only a fixed set of parameters:** resource, course, module, page, contexts, startDate, endDate, cursor. Anything else gets 400.
- **Path parameters are URL-encoded into the fixed template.**
- **Pagination cursors are HMAC-signed and bound** to the account and the read. A "next" link must have the same origin and path, and no credentials or fragment.
- **Redirects are never followed** (`redirect: "manual"`; a 3xx response gets 502).
- **OAuth routes redirect to the token page in this mode.**
- **J120 and the adversarial unit test** send POST, PUT, PATCH and DELETE, override headers, `_method` and path injection on every route. All are refused, and Canvas received only allowlisted GETs.

### Token exposure

The token exists:
- in the browser, only in the token field until the one `POST /credential`;
- on the server, only in that request and in the `Authorization` header of allowlisted GETs to the tenant host.

J119 checked every request and response, the page, the URL, localStorage, sessionStorage, IndexedDB, Cache Storage, the audit log, the Worker log and the AI request (refused; AI is off). **The token appeared nowhere else.** Diagnostic text also goes through `redact()`.

### Account isolation

- One row per account, every query keyed by account.
- The ciphertext is bound to the account and host.
- Cursors are bound to the account.
- Requests run in a per-account queue.

### Session and reauthentication

| Control | Behaviour |
|---|---|
| Passphrase | PBKDF2-SHA-256 hash only, 100,000 iterations |
| Sign-in limits | 5 failures per 15 minutes per client; 30 per hour in total. Each attempt is counted before the hash is computed |
| Session | A random 256-bit token in the `HttpOnly` cookie `northstar_owner` (`Secure`, `SameSite=Lax`), lasting 30 days. D1 stores only its hash |
| Request checks | Every state-changing route needs the app header and same-origin signals; no CORS |
| API rate limit | 600 requests per 10 minutes per session |
| Saving a token | Requires a sign-in less than **15 minutes** old. Otherwise 401 `reauthentication-required`, audited, and you are taken back to the sign-in panel (J117, J118) |

### Production Canvas host

| Check | Rule |
|---|---|
| Configuration | `NORTHSTAR_CANVAS_ORIGIN` must match `^https://[a-z0-9-]+(\.[a-z0-9-]+)+$` in personal-token mode: https only, no port, path or IP address. The deployment guard checks this again |
| Address you type | Normalized, then must **equal** `https://nnps.instructure.com`; otherwise refused (`institution-not-allowed`) before any request |
| Stored record | Must name the same host, or it is never decrypted |

## 6. Decisions

### A. Migration 0003

- **Exact change:** the one `CREATE TABLE canvas_credentials` above. One new, empty table; nothing existing is changed.
- **How it is applied:** in the deploy job of run 48205088266, before the new code, and only if:
  1. `NORTHSTAR_D1_MIGRATION_APPROVAL` equals `0003_canvas_credentials`;
  2. the script confirms it is additive;
  3. you approve the job.
- **Rollback:** leave the table; it is ignored by older code and by Stage A.
- **Assessment:** safe to approve. It is needed for Stage D: without it the deploy stops at the D1 check, safely.
- **Approve by:** GitHub › Settings › Environments › `northstar-505` › Environment variables › add `NORTHSTAR_D1_MIGRATION_APPROVAL` = `0003_canvas_credentials`.

### B. Production deployment

- **Run:** 48205088266. **Commit:** `adb9cedcff755801cf82eec2ee22195a6ffd3181`.
  - Version 5.0.5.4 (frozen).
  - Stage D, personal token, `https://nnps.instructure.com`, all 12 read-only resources, AI off.
  - Qualified locally (26/26 steps) and on GitHub (success).
- **Prerequisites, in order:**
  1. **Reject** 48099679236.
  2. Set the migration approval (Decision A).
  3. Make sure no application or Worker change is pushed until the deployment finishes.
  4. When 48205088266 shows *Waiting for review*, **approve** it.
- **Expected owner report:**
  - stage D;
  - migrations applied `0003_canvas_credentials`;
  - credential key `NORTHSTAR_CREDENTIAL_KEY_G1` created;
  - server secret kept;
  - all live checks passed, with health showing `5.0.5.4`;
  - no other Worker changed.
- **Assessment:** safe and eligible to approve once prerequisites 1–3 are met.

### C. Real Canvas connection (after a successful deployment; this is the separate connection approval)

1. Open `https://northstar-505.s0ndvyr.workers.dev` on the iPad.
2. **Before creating any token,** sign in and open the Canvas page. The token panel must read "Connect with a personal access token" and offer the "Canvas address" and "Personal access token" fields. If the page instead says Canvas is unavailable or not configured, stop and tell Claude the exact message: that would indicate a configuration or key problem.
3. In Canvas (Safari): Account › Settings › Approved Integrations › **New Access Token**. Give it a purpose ("NORTHSTAR") and an **expiry date**. Copy it.
4. In NORTHSTAR:
   1. sign in (or sign in again);
   2. **within 15 minutes,** on the Canvas page, enter `nnps.instructure.com`;
   3. paste the token into the token field only;
   4. press **Check and save token**.

   If it asks you to sign in again, do so and paste the token again.
5. **Verify without exposing the token:**
   - the message reads "Checked with Canvas and saved encrypted on this server. Synchronizing.";
   - the panel heading reads **"Connected with your personal token"**, with a status line "… saved <time> · last checked <time>";
   - the synchronization completes, and your real courses, assignments, grades and calendar appear;
   - after reloading the page, no token field is filled and nothing token-like is visible anywhere;
   - if something looks wrong, Claude can check the server's audit log with you. It records `canvas-credential` events and never the token.
6. **Report to Claude:** what you saw (counts, any wrong or missing item, screenshots that do not show the token field while it is filled). **Never send the token.**
7. **To stop at any time:** NORTHSTAR › Disconnect, **and** delete the token in Canvas.
