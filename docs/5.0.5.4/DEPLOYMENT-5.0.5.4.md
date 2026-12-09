# NORTHSTAR 5.0.5.4: deployment instructions

**Deliverable 13 of 15.**

**Deployment status: not deployed.** Every deployment of `northstar-505` waits for the owner's approval in the GitHub environment `northstar-505`. Claude never approves it.

## 1. What a push does

A push of the branch `claude/northstar-5-0-1-impl-re525z` that touches `apps/**` starts "NORTHSTAR 505 — Qualify and deploy" (`.github/workflows/northstar-505-deploy.yml`):

1. **Qualification.** The same steps as `qualify.sh`. A failure stops everything.
2. **Approval gate.** The workflow confirms that the environment requires a reviewer, then waits for the owner.
3. **Deploy job** (only after approval):
   - Check out exactly the qualified commit and build it.
   - Run the deployment guard. It accepts Stage A, or Stage D with an NSX-027 record.
   - Run the read-only D1 check (§3).
   - Apply the owner-approved additive migrations, if any.
   - Stage D OAuth only: put the developer-key secret.
   - **Stage D personal-token only: create the token encryption key if it is missing (§2).**
   - Deploy.
   - Create `NORTHSTAR_BFF_SECRET` if it is missing.
   - Owner sign-in (optional).
   - Live checks.
   - Confirm that no other Worker changed.
   - Write the owner report.

The committed configuration is **Stage A** (Canvas off). Deploying 5.0.5.4 as committed:
- changes nothing about Canvas;
- adds no secret;
- needs migration `0003_canvas_credentials` to be approved (§3), because the deployed database does not have it yet.

## 2. The token encryption key

| Property | Value |
|---|---|
| Name | `NORTHSTAR_CREDENTIAL_KEY_G<n>`, where `n` = `NORTHSTAR_CREDENTIAL_KEY_GENERATION` (empty = 1) |
| Created | Only at Stage D with `NORTHSTAR_CANVAS_AUTH: "personal-token"`, and only if missing. Never overwritten |
| Value | 32 random bytes generated on the GitHub runner (Node `crypto.randomBytes`), base64url, masked (`::add-mask::`), sent to `wrangler secret put` on standard input. Never printed, stored in GitHub or committed |
| Name check | The step validates `KEY_NAME` against `^NORTHSTAR_CREDENTIAL_KEY_G[1-9][0-9]?$` before use |
| Rotation | CREDENTIAL-SECURITY-5.0.5.4.md, Part C |

## 3. Database migration 0003 (owner approval required)

5.0.5.4 adds one migration:

```sql
CREATE TABLE canvas_credentials (account_id TEXT PRIMARY KEY, record TEXT NOT NULL, updated_at INTEGER NOT NULL);
```

It is additive: one new table, and no existing table or row is touched.

**Policy change (from 5.0.5.3).**
- **Before:** the workflow refused to deploy when any migration was pending.
- **Now:** it still refuses, unless:
  - the owner has set the GitHub environment **variable** (not a secret) `NORTHSTAR_D1_MIGRATION_APPROVAL` to exactly the pending names (for 5.0.5.4: `0003_canvas_credentials`);
  - `scripts/d1-migration-plan.mjs` confirms that every pending statement is `CREATE TABLE` or `CREATE [UNIQUE] INDEX` with no forbidden keyword (`DROP`, `ALTER`, `DELETE`, `UPDATE`, `INSERT`, `REPLACE`, `PRAGMA`, `ATTACH`, …).
- A non-additive migration is **never** applied by the workflow, even when approved.

**Owner steps (iPad Safari):**
1. GitHub › the repository › **Settings › Environments › northstar-505**.
2. **Environment variables › Add environment variable**.
3. Name `NORTHSTAR_D1_MIGRATION_APPROVAL`, value `0003_canvas_credentials`.
4. Re-run the waiting or failed deploy run (**Re-run all jobs**).

**If the variable is not set**, the deploy job stops at "Check the deployed database" with *Owner action required* and nothing is deployed. That is the expected first result.

## 4. Stage D with a personal token

Stage D needs the owner's explicit authorization and the NSX-027 reference. The procedure is in OWNER-CONNECTION-GUIDE-5.0.5.4.md, Part B.

The guard requires:
- `NORTHSTAR_BFF_MODE: "canvas"`;
- `NORTHSTAR_CANVAS_AUTH: "personal-token"`;
- `NORTHSTAR_CANVAS_ORIGIN`: https, lower case, no path, no port;
- `NORTHSTAR_CANVAS_CLIENT_ID: ""` (no developer key);
- `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD` containing `NSX-027`;
- `NORTHSTAR_CANVAS_RESOURCES`: a valid subset of the 12, or empty;
- `NORTHSTAR_CREDENTIAL_KEY_GENERATION`: empty or 1–99;
- no AI switch.

## 5. After deployment

The workflow's owner report (job summary) lists:
- database: pending, approved, applied;
- credential key: created, existing, or not applicable;
- the Canvas mode;
- live checks;
- the unchanged-Workers comparison.

No value of any secret appears in it.
