# Phase 5.0.1 — Secure Canvas Authorization Procedure (owner)

**Three different things are involved; only the last is the owner's normal sign-in** (reconciled with the code on 2026-11-30):

| Requirement | Who provides it | Where it is enforced |
|---|---|---|
| **Policy permission**: written confirmation that this use is permitted under the Instructure API Policy (NSX-027 / NS-CAN-011) | Institution (Instructure Customer), and Instructure where required | BFF gate: `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD` must be set, or `canvas` mode refuses OAuth start (`?canvas=gate-closed`) and every read (403 `gate-closed`) |
| **Developer key**: client ID and secret with enforced read-only scopes (OAuth mode, the only real mode implemented in 5.0.1) | A Canvas administrator of the institution | Canvas, during OAuth (scopes); BFF config (`NORTHSTAR_CANVAS_CLIENT_ID` and `NORTHSTAR_CANVAS_CLIENT_SECRET`, server-side only) |
| **The owner's Canvas sign-in**: the student logs in to Canvas as usual and approves NORTHSTAR on Canvas's authorization screen | The owner | Canvas. NORTHSTAR never sees the password; it receives an authorization code, exchanged server-side |

A personal-access-token mode (the 4.4 method) is **not implemented** in 5.0.1. See CANVAS-AUTHENTICATION-ARCHITECTURE-REVIEW.md and owner decision OD-501-07.

This is the procedure for connecting a **real** Canvas tenant once the external gate is satisfied. It is not needed for development or for the simulated provider. **Do not paste any secret, token, password or client secret into chat, an issue, a commit or a document.** Secrets go only into environment variables on the machine that runs the BFF.

## Step 0 — External gate (NSX-027 / NS-CAN-011): must be completed first

1. Obtain written confirmation from the institution (the Instructure Customer) — and from Instructure where its API Policy requires it — that this single-user, read-only NORTHSTAR use is permitted, stating the tenant, the account role (student), and the read-only scopes listed in step 2.
2. Record the confirmation's reference (for example `AUTH-2026-001`) in `docs/5.0.1/DECISIONS-AND-RETIREMENT-REGISTER-5.0.1.md` (NSX-027 row) with its date. Keep the document itself outside the repository if it contains personal data.

Until this reference exists, the BFF in `canvas` mode keeps the gate closed: it answers status requests, refuses OAuth start (redirects with `?canvas=gate-closed`) and refuses every read (403 `gate-closed`). No Canvas request is made.

## Step 1 — Developer key (institution administrator)

Request an API developer key with **enforced scopes**, redirect URI `https://<your NORTHSTAR origin>/api/northstar/v1/oauth/callback`, and only these scopes (all GET):

```
url:GET|/api/v1/users/:user_id/profile
url:GET|/api/v1/courses
url:GET|/api/v1/users/:user_id/enrollments
url:GET|/api/v1/courses/:course_id/assignment_groups
url:GET|/api/v1/courses/:course_id/assignments
url:GET|/api/v1/courses/:course_id/students/submissions
url:GET|/api/v1/courses/:course_id/modules
url:GET|/api/v1/courses/:course_id/modules/:module_id/items
url:GET|/api/v1/courses/:course_id/pages
url:GET|/api/v1/courses/:course_id/pages/:url_or_id
url:GET|/api/v1/courses/:course_id/files
url:GET|/api/v1/calendar_events
```

## Step 2 — Configure the BFF (on the machine that runs it; never committed)

```bash
cd apps/web
export NORTHSTAR_BFF=canvas
export NORTHSTAR_CANVAS_ORIGIN="https://<tenant>.instructure.com"
export NORTHSTAR_PUBLIC_ORIGIN="https://<your NORTHSTAR origin>"   # http://127.0.0.1:5173 is accepted for local development only
export NORTHSTAR_CANVAS_CLIENT_ID="<developer key ID>"
read -rs NORTHSTAR_CANVAS_CLIENT_SECRET && export NORTHSTAR_CANVAS_CLIENT_SECRET   # typed, not echoed, not in shell history
export NORTHSTAR_BFF_SECRET="$(node -e 'console.log(require("crypto").randomBytes(32).toString("base64url"))')"
export NORTHSTAR_CANVAS_AUTHORIZATION_RECORD="AUTH-2026-001"   # the step 0 reference
npm run dev          # or: npm run build && npm run preview
```

The server log line `[northstar-bff] Canvas mode, tenant …, gate open` confirms the configuration without printing any secret. `NORTHSTAR_PUBLIC_ORIGIN` must exactly match the address the browser uses and the redirect URI registered on the developer key. The BFF session store is in memory (R-501-06), so restarting the server requires connecting again.

## Step 3 — Connect

Open **Settings → View Canvas status → Connect Canvas**. Canvas shows its own authorization screen; approve read-only access. You return to NORTHSTAR, and the first synchronization starts. The page shows the tenant, your name, the last successful sync, every scope's state and the content coverage.

## Step 4 — Record what was verified

Record in the test evidence map (TEST-EVIDENCE-MAP-5.0.1.md §4) only what you observed on the real tenant: which scopes synchronized, which were permission-denied, and any rejected records. That record — not the simulated journeys — is the Canvas verification (V-501-01..05).

## Disconnect and revocation

**Canvas page → Disconnect.** The BFF revokes the token at Canvas and forgets it. Cached Canvas data stays (marked stale) unless you choose "Disconnect and remove cached records". Your personal notes and plans are always kept. You can also revoke NORTHSTAR in Canvas (Account → Settings → Approved Integrations); NORTHSTAR then shows "Authorization expired or revoked" on the next refresh and stops reading.
