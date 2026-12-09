# NORTHSTAR 5.0.5.4: Stage D (read-only Canvas with the owner's personal token)

**Authorization.** The owner authorized Stage D on 2026-12-08/09:
- "We are authorizing and proceeding with NORTHSTAR Stage D."
- The owner states that the school office directly permitted the use of a personal Canvas API token for NORTHSTAR.

**This authorization does not:**
- approve the deployment in GitHub;
- approve database migration 0003;
- connect NORTHSTAR to the owner's Canvas account.

Each of these stays a separate owner action (§6).

## 1. Stage D configuration (`apps/worker/wrangler.jsonc`)

| Variable | Value | Source |
|---|---|---|
| `NORTHSTAR_BFF_MODE` | `canvas` | Stage D authorization |
| `NORTHSTAR_CANVAS_AUTH` | `personal-token` | D-5054-01 |
| `NORTHSTAR_CANVAS_ORIGIN` | `https://nnps.instructure.com` | Owner's answer, 2026-12-09. Also the host the frozen 4.4 bridge used |
| `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD` | `NSX-027 owner attestation 2026-12-08 school office permission` | Owner's chosen reference, 2026-12-09 |
| `NORTHSTAR_CANVAS_RESOURCES` | empty = all 12 read-only resources | Owner's answer "All 12" |
| `NORTHSTAR_CANVAS_CLIENT_ID` | empty | Not used with the personal token |
| `NORTHSTAR_CREDENTIAL_KEY_GENERATION` | empty = 1 (`NORTHSTAR_CREDENTIAL_KEY_G1`) | First key |
| AI variables | empty | Live inference stays off (Addendum §8) |

**What is pinned by tests:**
- `apps/worker/test/worker.test.ts` pins exactly these values.
- `apps/worker/test/deployment.test.ts` checks that the deployment guard accepts this configuration as Stage D with the personal token, and that the Stage A configuration (Canvas off) stays valid as the rollback target.
- The guard refuses each of the following: a client id with the personal token, a missing NSX-027 record, an `http` or path origin, a write resource, key generation 0, and an AI model.

**The request allowlist is unchanged: 12 GET-only paths.**
- No write method, no announcements and no discussions (D-503-01).
- Section 4 lists the tests that prove it.

## 2. NSX-027

### 2.1 What NSX-027 requires

`docs/5.0.0/EXECUTION-PLAN-AND-EVIDENCE-REGISTER.md` §NSX-027 sets out the requirement:
- **Deliverable:** "Written institution/Customer or Instructure authorization, approved tenant/domain and developer-key scope matrix, documented OAuth flow and data/action disclosure."
- **Acceptance:** "No live API request occurs until the authorization document is recorded and the approved scope matrix is reviewed. A user token or a developer key alone is not treated as policy authorization."

The Worker enforces this as a gate. With an empty `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD`, the Worker makes no Canvas request.

### 2.2 The evidence the owner reported (2026-12-09)

**Form.** A written letter from the WHS school office, dated 2026-12-08. In the owner's summary, it states that the owner "has granted permission for the use of a Canvas API token for the project NORTHSTAR". It is signed by a member of the office staff.

**Custody.**
- The owner holds the letter.
- It is **not** in the repository, by design: the repository is not the place for a school document or a staff member's name.
- Claude has not seen the letter, only the owner's summary of it.

### 2.3 Assessment, element by element

| NSX-027 element | Status | Basis |
|---|---|---|
| Written institution authorization | **Present** (held by the owner) | The letter is written, dated, signed, issued by the school, and names NORTHSTAR and a Canvas API token |
| Instructure authorization | **Not obtained, and not claimed** | The deliverable says institution **or** Instructure, so it is not required. See §2.4 |
| Approved tenant/domain | **Recorded by the owner**, not named in the letter | `https://nnps.instructure.com` |
| Scope matrix | **Recorded by the owner**, not named in the letter | 12 GET-only resources (CANVAS-API-FEATURES-AND-SYNC-5.0.5.4.md §1). The letter does not grant or limit scopes; NORTHSTAR limits itself |
| OAuth flow | **Not applicable in personal-token mode** | D-5054-01 replaced it for this mode; the developer-key flow is kept and documented (5.0.5.3) |
| Data/action disclosure | **Documented** | Read-only; no write; the token is stored encrypted server-side (CREDENTIAL-SECURITY-5.0.5.4.md) |
| "A user token … alone is not treated as policy authorization" | **Respected** | The gate opens on the recorded written permission, not on the token |

**Result.** NSX-027 is resolved for **Stage D, personal-token, GET-only** on the owner's recorded written evidence. It is not resolved for anything wider:
- writes of any kind;
- announcements or discussions (D-503-01);
- other hosts;
- other people's accounts.

### 2.4 What is not claimed

- **The school's permission does not override Instructure's terms.** It is not claimed to.
  - The Instructure site's warning about personal tokens and Instructure's API policy still apply.
  - Whether Instructure would treat NORTHSTAR as a customer-authorized user application has **not** been determined.
  - The owner accepted this residual when authorizing Stage D (D-5054-01 records the warning).
- **It is not verified that the office's signer has authority over the district's Canvas tenant.** The letter comes from the school office; the tenant is the district's (`nnps`).
- **No institutional policy statement is recorded** beyond the owner's summary of the letter.

### 2.5 Is an amendment to the earlier decision required?

**No amendment is required to proceed with Stage D.**
- D-5054-01 left the NSX-027 gate unchanged and said Stage D still needed "the owner's reference". That reference is now recorded, and its evidence is written.

**The owner may still choose to change the reference wording.** This is optional, not a gate.
- The chosen reference says "owner attestation". The evidence is a school office letter.
- A wording that names the evidence exactly would be: `NSX-027 2026-12-08 WHS office letter`.
- Changing it is a one-line configuration change. It produces a new commit and needs a new qualification and approval.

**A new owner decision is still required for:**
- announcements and discussions (D-503-01, closure report M-6);
- any change to the allowlist.

## 3. Preflight (2026-12-09)

| Item | Result | Evidence |
|---|---|---|
| Repository and branch | `s0ndvyr/NORTHSTAR-5.0`, `claude/northstar-5-0-1-impl-re525z`. History preserved: no rebase, no force-push | `git log` |
| Production now | `northstar-505` answers `{"worker":"northstar-505","version":"5.0.5.2","ok":true}`: Stage A, Canvas off. A signed-out `/bff/status` request gets `owner-auth-required` | `curl` on 2026-12-09 |
| Worker configuration | Stage D values (§1). The guard accepts them. AI stays off | Worker tests; guard dry run |
| GitHub environment `northstar-505` | Required reviewer `s0ndvyr`. Secrets `CLOUDFLARE_API_TOKEN` and the owner passphrase are proven by the successful 5.0.5.2 deployment (run 48081487498). `NORTHSTAR_CANVAS_CLIENT_SECRET` is **not needed** with the personal token. The variable `NORTHSTAR_D1_MIGRATION_APPROVAL` is **not set** (owner action, §6). The environment settings API is not reachable from this session, so settings are confirmed from run evidence only | Run 48081487498; workflow file |
| D1 | Migrations 0001–0002 applied (the 5.0.5.2 deployment reported "No migrations to apply"). 0003 is pending and needs the owner's approval (§5) | `apps/worker/migrations/` |
| Encryption key | Created by the deploy job once, on the runner, with 32 random bytes. It is masked, sent to the Worker through standard input, and stored only as the Worker secret `NORTHSTAR_CREDENTIAL_KEY_G1`: never in GitHub, D1 or the repository. An existing key is kept | Workflow step "Canvas token encryption key" |
| Key rotation | Raise `NORTHSTAR_CREDENTIAL_KEY_GENERATION` to 2. The next deploy creates `…_G2` and leaves `…_G1` in place. The Worker keeps G1 as the previous key: the stored token still opens, and is re-encrypted under G2 on its next use (audit `re-encrypted`). Delete `…_G1` in the dashboard only after that. *(Corrected 2026-12-09: this row first said, wrongly, that rotation forces a reconnect.)* | CREDENTIAL-SECURITY-5.0.5.4.md Part C |
| Authentication | Owner passphrase: the Worker holds only a PBKDF2-SHA-256 hash secret. The session is a random 256-bit token in the cookie `northstar_owner` (`HttpOnly`, `Secure` on https, `SameSite=Lax`, `Path=/`; 30 days). D1 stores only its SHA-256 hash | `apps/worker/src/owner-auth.ts`; Worker tests |
| CSRF | `SameSite=Lax` (needed for the developer-key return from Canvas). Every state-changing route also requires the custom header and same-origin signals. No CORS | `owner-auth.ts`; Worker tests; J120 |
| Reauthentication | Saving or replacing a token needs a sign-in less than 15 minutes old. Otherwise the request is refused with `reauthentication-required`, and the owner is shown how to recover | Worker tests; **J117, J118 (new)** |
| Account isolation | One row per account (`account_id`). The ciphertext is bound to the account and the host (AES-GCM associated data). A record moved to another account or host does not open | Adversarial tests |
| Concurrency | The deploy job group is `northstar-505-deployment` with `cancel-in-progress: false`: one deployment at a time, never interrupted | Workflow file |
| Rollback | RECOVERY-AND-ROLLBACK-5.0.5.4.md §2. Preferred: return to Stage A (Canvas off; a valid configuration, tested), push, approve. The migration is not rolled back (§5) | Deployment test "Stage A stays a valid configuration" |

## 4. Security qualification closed at Stage D

The new browser journeys are in `apps/web/e2e/worker-personal-token.pw.mjs`.
- They run against a **real local Worker**: `wrangler dev`, port 8789, personal-token mode, simulated Canvas fixture, local D1.
- That Worker has real owner sessions. Session age is changed directly in the local D1 database.

| Journey | What it proves |
|---|---|
| **J117** | A recent sign-in can save the token. The connection works and syncs. The audit log records "connected" |
| **J118** | **After 15 minutes (aged session):**<br>• the save is refused;<br>• no Canvas request is made and nothing is stored;<br>• the audit log records `reauthentication-required`;<br>• the token is not kept in the browser.<br>**The owner sees the recovery path on the sign-in panel:** "For your security, sign in to NORTHSTAR again before saving a token. Then paste the token again; it was not kept."<br>**After signing in again,** the save succeeds.<br>**An aged session can still sync.** Only saving the token needs a recent sign-in |
| **J119** | **Every request and response is captured.** Only the `POST /credential` body carries the token. **The token does not appear in:**<br>• any response;<br>• the page, the URL, localStorage, sessionStorage, IndexedDB or Cache Storage;<br>• the audit log;<br>• the Worker's own log;<br>• the AI request, which the Worker refuses because AI is off |
| **J120** | **Write-shaped requests through every route are rejected.** This covers POST, PUT, PATCH and DELETE, method-override headers, `_method`, path injection and alternative paths. Every answer is 400, 403, 404 or 405, and no route proxies. **What the fixture's Canvas saw:** only GET requests on the 12 allowlisted paths |

**A real defect found and fixed.** J118 found that the reauthentication message was lost: signing out unmounted the token panel that showed it. The message is now carried to the sign-in panel (`signInNotice`). The journey fails on the earlier code (negative control).

**Unit-level adversarial test (new).** `personal-token-adversarial.test.ts` tries every resource × method × override combination. Canvas receives only allowlisted GETs. Two negative controls make the test fail: an injected POST, and a non-allowlisted GET.

**Live check (new A-4g).** After deployment, a signed-out `POST /credential` must answer 401 `owner-auth-required`. The check sends empty values, never a token.

## 5. Migration 0003: approval request

**File:** `apps/worker/migrations/0003_canvas_credentials.sql`

```sql
CREATE TABLE canvas_credentials (
  account_id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
```

**Impact.**
- One new, empty table.
- No existing table, row or index is changed.
- The deploy job applies it **before** the new code is uploaded, only if all of the following hold:
  1. the owner has set `NORTHSTAR_D1_MIGRATION_APPROVAL` to exactly the pending migrations (`0003_canvas_credentials`);
  2. `scripts/d1-migration-plan.mjs` confirms they only add tables or indexes;
  3. the owner has approved the deploy job.
- Afterwards nothing may remain pending, or the job stops before deploying.

**If the variable is not set.** The job stops at "Check the deployed database", and **nothing is deployed**. That is safe: production stays 5.0.5.2.

**Rollback.**
- The table stays. Older code (5.0.5.2, 5.0.5.3, Stage A) does not read it.
- Dropping the table would delete the stored encrypted token. That is destructive, needs the owner's explicit authorization, and is not part of any rollback.

**Approval request.**
- Set the variable `NORTHSTAR_D1_MIGRATION_APPROVAL` = `0003_canvas_credentials` in GitHub › Settings › Environments › `northstar-505` › Environment variables.
- **Claude does not set it.**

## 6. Owner actions, in order

1. **(Optional)** Change the NSX-027 reference wording (§2.5).
2. Set `NORTHSTAR_D1_MIGRATION_APPROVAL` = `0003_canvas_credentials` (§5).
3. Approve the waiting deploy job of the Stage D run. Only do this if its qualification job succeeded and its commit is the one in the evidence file.
4. Check the run's owner report:
   - stage D;
   - migration applied: `0003_canvas_credentials`;
   - credential key: created;
   - live checks: all passed.
5. **Separate connection approval.** Then, on the iPad:
   1. create a token in Canvas with an expiry date (Account › Settings › Approved Integrations › New Access Token);
   2. sign in to NORTHSTAR;
   3. within 15 minutes, paste the token **only** into NORTHSTAR's Canvas page;
   4. save, then sync.

   **Never paste it into Claude, GitHub, email or a note.**
6. Verify your real data (OWNER-CONNECTION-GUIDE Part D) and the iPad checklist (IPAD-PWA-TESTING §3). Report the results, never the token.
7. On disconnect, also delete the token in Canvas.
