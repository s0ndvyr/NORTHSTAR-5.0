# NORTHSTAR 5.0.5.4: implementation specification and architecture audit

**Deliverables 1 and 2 of 15.** Title: *Canvas Personal API Integration, Security & Full Feature Implementation*.

- Branch: `claude/northstar-5-0-1-impl-re525z`.
- Baseline: `7fcb7384f7b4937ac05d7f6376684fad1e26acb4` (NORTHSTAR 5.0.5.3).
- Version: 5.0.5.4 (`npm run version:bump`, recorded in `apps/web/release/app-versions.json`).

## 1. Owner decision D-5054-01 and roadmap position

The owner's master directive for 5.0.5.4 (received 2026-12-08, UTC) states:

> "The owner has personally confirmed with the school's office that using a personal Canvas API token is permitted by the school, even though the Instructure site displays a warning concerning pasting personal API tokens."
>
> "The owner has therefore approved personal Canvas API token authentication as the architectural direction for NORTHSTAR."

It is recorded in `docs/5.0.5/OWNER-DECISION-REGISTER-5.0.5.md` under "5.0.5.4 master directive, Part II §4". **D-5054-01** is a cross-reference label Claude assigned for code comments and documents. The owner supplied no decision ID, and the label is not one (the register's rule against invented decision numbers applies).

**What it supersedes**

- Addendum §3 (OD-501-07, "PAT … not approved") is superseded **for the purpose stated**. Addendum §3 itself allowed this: "unless a later explicit owner decision authorizes it".

**What it does not change**

| Decision | Status in 5.0.5.4 |
|---|---|
| **NSX-027 gate** | Unchanged. Stage D still requires an NSX-027 reference in `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD`. The owner's confirmation with the school office is the likely content of that reference, but the owner records it: Claude does not invent it. |
| **The directive's own connection gate** | Unchanged: "Connect to the owner's actual Canvas account without the separate connection approval" is not authorized. |
| **D-503-01** (announcements and discussions link-only) | Unchanged. See CANVAS-API-FEATURES-AND-SYNC-5.0.5.4.md. |
| **NS-SCOPE-001** (no quizzes, submissions or editors) | Unchanged. |
| **$0 AI policy** | Unchanged. |
| **OD-501-06 bundle budgets** | Unchanged. |

**Roadmap position.** 5.0.5.4 is a separately tracked initiative inside Phase 5.0.5. It follows 5.0.5.3 (Canvas integration completion with OAuth) and adds a second authentication mode. The OAuth (developer-key) mode is kept intact and selectable, so no previously approved scope is removed. The two modes are mutually exclusive per deployment (`NORTHSTAR_CANVAS_AUTH`).

## 2. Architecture audit (WP-01)

Audit of the baseline `7fcb738`, as it relates to a personal token.

| Area | Baseline finding | Consequence for 5.0.5.4 |
|---|---|---|
| Canvas access | Only via the BFF (`apps/web/server/bff/handler.ts`) behind the Worker. The browser never calls Canvas. The allowlist has 12 GET-only entries (`canvas-allowlist.ts`) | Reuse the read path unchanged. Only how each read is authenticated changes |
| Credential handling | OAuth tokens sealed with AES-GCM under `NORTHSTAR_BFF_SECRET`, in BFF sessions **per browser** (`bff_sessions`) | A personal token belongs to the **account**, not a browser session. New per-account store, separate key, separate table |
| Owner authentication | Passphrase sign-in, session cookie (HttpOnly, SameSite=Lax, Secure), sessions in D1 | Add reauthentication (session ≤ 15 min old) for saving a token |
| CSRF / CORS | Custom header, Origin and `Sec-Fetch-Site` checks; no CORS | Applies unchanged to the new routes |
| Rate limits | D1 fixed windows (API, login) | Add a durable token-save limit (10 per hour) plus a BFF validation-failure limit (5 per 15 min) |
| Audit | `audit_events` with outcome classes, no secrets | Add `canvas-credential` events |
| Database changes in deployment | The deploy workflow stopped on any pending D1 migration ("never migrated") | A new table needs a controlled path. See §4 and DEPLOYMENT-5.0.5.4.md §3 |
| Service worker | Never caches `/api/` | Unchanged; verified by J111 |
| AI | AI modules separate from the BFF. Secret scrubbing (including a Canvas-token pattern). Live inference disabled until zero-spend verification | Add a structural test that the AI modules cannot reach the credential |
| Bundle | JS at 803 KiB with the new UI (budget 800) | Terser minifier instead of raising the budget (§4) |
| Documentation hosts | Canvas documentation hosts are unreachable from the build environment | No endpoint is added; nothing can be re-verified (KNOWN-LIMITATIONS L-2) |

## 3. Design

```
iPad (Safari / PWA)                Worker northstar-505                         Canvas (configured host only)
  Canvas page: token field ──POST /credential──> owner session ≤ 15 min, 10/h
  (cleared on submit)                            BFF: normalize institution == NORTHSTAR_CANVAS_ORIGIN
                                                 GET /api/v1/users/self/profile ───────> validate (no redirect, 64 KB, JSON, numeric id)
                                                 seal AES-256-GCM (key NORTHSTAR_CREDENTIAL_KEY_G<n>)
                                                 D1 canvas_credentials[owner] = envelope + state
  sync ──GET /provider/read?resource=…──>        open envelope → Bearer → allowlisted GET ─> Canvas
       <── mapped records (never the token) ──   401 → erase envelope, state "invalid"
```

| Component | File | Change |
|---|---|---|
| Envelope crypto | `apps/web/server/bff/crypto.ts` | `sealCredential` / `openCredential`, key ring, HKDF key and key id, versioned envelope `nscred1` |
| Credential record | `apps/web/server/bff/credential-store.ts` | Record type, memory store (development), `plausibleToken`, `normalizeInstitutionOrigin` |
| Configuration | `apps/web/server/bff/config.ts` | `authMode`, `credentialKeys`; token mode needs no OAuth client but refuses to start without a key |
| BFF | `apps/web/server/bff/handler.ts` | `POST /credential`, token-mode status, read and disconnect, revocation detection, lazy re-encryption, per-account queue and cursor binding |
| Worker storage | `apps/worker/src/d1-credential-store.ts`, `migrations/0003_canvas_credentials.sql` | D1 table, one row per account |
| Worker gate | `apps/worker/src/index.ts`, `owner-auth.ts`, `rate-limit.ts`, `bff.ts`, `env.ts` | Reauthentication, rate limit, audit, key wiring |
| Deployment | `scripts/deploy-guard.mjs`, `scripts/d1-migration-plan.mjs`, `scripts/deploy-summary.mjs`, `.github/workflows/northstar-505-deploy.yml` | Stage D token mode, key provisioning, owner-approved additive migration |
| Client | `src/domain/bff-contract.ts`, `provider-transport.ts`, `src/provider/useProviderStore.ts`, `ProviderViews.tsx`, `workspaces.css` | Connection center panel, messages, re-probe after a failed sync |
| Build | `apps/web/vite.config.ts`, `package.json` | Terser 5.36.0 (exact) |

### Defects found and fixed during 5.0.5.4

| Defect | Found by | Fix |
|---|---|---|
| Pagination cursors bound to `("acct-" + id).slice(0, 16)`: two accounts sharing a 16-character prefix could replay each other's cursors | Adversarial test "cursor signed for one account is rejected for another" | Bind the full `acct:<id>`. Negative control: the test fails on the old code |
| A token revoked in Canvas was explained only after the next status poll | Journey J114 | Re-probe the status after an unsuccessful sync |

## 4. Changes to established mechanisms (owner awareness required)

1. **Deployment and D1 migrations.**
   - **Before:** the deploy workflow refused to run if any migration was pending.
   - **Now:** a pending migration still stops the deployment unless **both** conditions hold:
     - the owner sets the GitHub environment variable `NORTHSTAR_D1_MIGRATION_APPROVAL` to exactly the pending migration names;
     - `scripts/d1-migration-plan.mjs` verifies that every pending statement is additive (`CREATE TABLE` / `CREATE INDEX` only).
   - **Tests:** the old test was replaced by stricter tests: unapproved, mismatched, non-additive, and approved additive.
   - This is stricter in what it accepts, but it is a change. It is reported here and in the closure report.
2. **Minifier.**
   - **Change:** esbuild was replaced by terser (exact version 5.36.0, two compress passes), with the same output semantics.
   - **Why:** the new connection panel pushed JS to 803 KiB against the 800 KiB budget. The budget was **not** raised (OD-501-06). After the change: 789.7 KiB JS.
   - **Tests:** all journeys pass on the terser build.

## 5. Work packages

| WP | Delivered in | Evidence |
|---|---|---|
| WP-01 Audit | §2 | — |
| WP-02 Threat model | THREAT-MODEL-5.0.5.4.md | T-01…T-21 mapped to tests |
| WP-03 Storage and encryption | CREDENTIAL-SECURITY-5.0.5.4.md | crypto suite |
| WP-04 Session and Worker security | §3; WORKER-ENDPOINTS-AND-DATA-5.0.5.4.md | Worker `personal-token.test.ts` |
| WP-05 Connection and validation | §3 | BFF "connecting with a personal token" |
| WP-06 Communication infrastructure | Unchanged read path plus token authentication | adversarial suite |
| WP-07 Courses, assignments, calendar, grades | CANVAS-API-FEATURES-AND-SYNC-5.0.5.4.md | J111 plus existing journeys |
| WP-08 Content, resources; announcements and discussions | Same (announcements and discussions **deferred**, D-503-01) | — |
| WP-09 Synchronization | Same, §2 | J111, J114 |
| WP-10 Connection center | `PersonalTokenPanel` | J111–J116 |
| WP-11 AI | AI unchanged; Canvas records reach AI only through the existing user-selected context; credential unreachable | Worker "AI path cannot reach the Canvas credential"; `ai-privacy.test.ts` |
| WP-12 Security qualification | SECURITY-TESTING-5.0.5.4.md | — |
| WP-13 iPad/PWA | IPAD-PWA-TESTING-5.0.5.4.md | J116 (emulated) |
| WP-14 Documentation | This folder | CLOSURE-REPORT-5.0.5.4.md |
