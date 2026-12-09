# NORTHSTAR 5.0.5.4: recovery and rollback

**Deliverable 14 of 15.**

No procedure below deletes academic data in the browser.
- Canvas records cached in IndexedDB are kept or removed only when the owner chooses at disconnect.
- Personal data is always kept.

No D1 table is ever dropped by any NORTHSTAR workflow. Doing so would need a separate, explicit owner authorization.

## 1. Situations

| Situation | Steps | Effect |
|---|---|---|
| **Token stopped working** (expired or deleted in Canvas) | NORTHSTAR shows "Your token stopped working" and has already erased its copy. Create a new token in Canvas and paste it in the panel | Sync resumes. Cached data was kept |
| **Saved token cannot be used** ("unreadable": key missing, rotated away or record damaged) | Paste the token again (or a new one). It is sealed under the current key | Nothing else is affected |
| **Suspected token exposure** | 1. Delete the token in Canvas (Account › Settings › Approved Integrations).<br>2. Disconnect in NORTHSTAR.<br>3. Create a new token with an expiry date and save it | The exposed token is dead at the source |
| **Suspected key exposure** | Do the token-exposure steps, then rotate the key (CREDENTIAL-SECURITY-5.0.5.4.md, Part C) | The old key opens nothing that is still valid |
| **Stop using Canvas entirely** | 1. Disconnect.<br>2. Delete the token in Canvas.<br>3. Optionally return to Stage A (§2) | No credential remains on the server |

## 2. Rolling back the deployment

| Option | How | Notes |
|---|---|---|
| **A. Return to Stage A (Canvas off)** | Claude reverts the Stage D values in `apps/worker/wrangler.jsonc` on the branch, pushes, and the owner approves the deployment | Preferred. Fully qualified. Disconnect first if the stored credential should also be deleted. Otherwise the encrypted row stays in D1, unused (Stage A never opens it) |
| **B. Previous Worker version** | Cloudflare dashboard › Workers & Pages › northstar-505 › Deployments › choose the earlier version › **Rollback** | Fast, but the running version then differs from the branch. Follow with option A or a fix. 5.0.5.3 code ignores the `canvas_credentials` table |
| **C. Revert the 5.0.5.4 commits** | `git revert` of the 5.0.5.4 commits on the branch (no force-push, no history rewrite), then push and approve | Produces a qualified 5.0.5.3-equivalent build. The table stays (additive). The secret `NORTHSTAR_CREDENTIAL_KEY_G<n>` stays until deleted in the dashboard |

**The migration is not rolled back.** Migration 0003 only adds a table that older code does not read, so leaving it is safe. Removing it would be destructive: it deletes the stored ciphertext. It needs the owner's explicit authorization, and it is not needed for any rollback above.

## 3. Verifying a recovery

After any of the steps above:
- the Canvas page shows the expected state: "Connected", "Connect with a personal access token", or (after a return to Stage A) the state that Canvas is not configured or not enabled on the server;
- the deploy workflow's owner report shows the stage and the credential-key row;
- the audit log (`/owner/audit`, owner only) shows `canvas-credential` events (`deleted`, `connected`, `replaced`, `revoked-detected`), and no token.
