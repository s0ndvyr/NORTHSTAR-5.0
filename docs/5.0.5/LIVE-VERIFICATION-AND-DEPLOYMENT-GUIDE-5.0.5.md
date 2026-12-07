# Phase 5.0.5 — Live Verification and Deployment Guide (WP-8)

**Status (2026-12-07):**
- **Stage A is authorized** (OWNER-DECISION-REGISTER-5.0.5.md).
- Stages B, C and D still need their own gates (§0).
- The D1 database `northstar-505` exists, with migrations 0001 and 0002 applied.
- The first deploy from Claude's environment failed at the static-file upload (RELEASE-5.0.5.2.md §3). It left an empty `northstar-505` Worker object, with no version and no deployment.
- **Deployments now run from GitHub Actions** (workflow "NORTHSTAR 505 — Qualify and deploy"), after qualification and the owner's approval, with no terminal: IPAD-FIRST-WORKFLOW-5.0.5.md. §2 "Stage A from a Codespace" remains a manual fallback only.
- Claude has not changed DNS, any route or domain, or the frozen 4.4 `northstar-bridge` Worker.

## 0. Gates

| Stage | What it turns on | Gate (owner, in writing) | Recorded where |
|---|---|---|---|
| A | The `northstar-505` Worker on its own `workers.dev` address, with Canvas **off** and AI **off** | **Deployment authorization** (Addendum §4) | OWNER-DECISION-REGISTER-5.0.5.md |
| B | Live **model-qualification** tests | 1. **Zero-spend account verification** (ZERO-SPEND-VERIFICATION-5.0.5.md). 2. **Authorization for live model tests** (Addendum §8) | ZERO-SPEND-VERIFICATION §5; decision register |
| C | AI for the owner with **one qualified model** | Stage B results reviewed. **Owner decision** naming the model, recorded in a reviewed commit (AI-FOUNDATION §5) | `apps/web/src/domain/ai-models.ts` (status `qualified`); decision register |
| D | **Real Canvas** (read-only) | **NSX-027 written authorization** and a school-issued developer key (CANVAS-AUTHORIZATION-REQUEST-5.0.5.md) | NSX-027 row; decision register |

Stages are independent after A. Each one can be stopped by removing what it added (§6).

**Never:**
- paste secrets, tokens, account IDs or billing details into chat or the repository;
- reuse the 4.4 Worker's configuration, secrets or routes;
- add a custom domain or change DNS without a separate decision.

## 1. Before stage A (on the owner's computer or Codespace)

1. Use the exact qualified commit: **`985989ef4b6e2ab66fbf56cb8fdd3a9006390c6c`** (5.0.5.2; evidence/QUALIFICATION-5.0.5.2.md). Its log must end with `RESULT: ALL STEPS PASSED`.
2. `cd apps/worker && npx wrangler login`. This is the owner's own account session.
   - In a browser Codespace, the final redirect to `localhost:8976/…` may fail to load. If it does, copy that whole address and run `curl "<address>"` in a second terminal.
3. `npx wrangler whoami`. Confirm it is the intended account. Do not share the output.

**Why not Claude's environment for the first deploy.** That environment injects the API token into every request to `api.cloudflare.com`, which overwrites the upload token that the static-file upload needs (RELEASE-5.0.5.2.md §3). Afterwards, calls that use the API token work from there: secrets, D1, settings and listings, and deploys whose static files are unchanged.

## 2. Stage A: deploy the Worker with Canvas and AI off

**Already done (2026-12-07):**
- the D1 database `northstar-505` was created, and its id is committed in `apps/worker/wrangler.jsonc`;
- migrations 0001 and 0002 were applied remotely;
- `NORTHSTAR_PUBLIC_ORIGIN` is `https://northstar-505.s0ndvyr.workers.dev`.

`NORTHSTAR_BFF_MODE` stays `"off"` and every AI variable stays `""`. `keep_vars` is `false`, so the file is the source of truth: variables edited in the dashboard are replaced on the next deploy.

### Stage A from a Codespace

`<commit>` is the qualified 5.0.5.2 commit, `985989ef4b6e2ab66fbf56cb8fdd3a9006390c6c`.

```
cd /workspaces/NORTHSTAR-2.0
git fetch origin claude/northstar-5-0-1-impl-re525z
git worktree add --detach /workspaces/ns-505-deploy <commit>
cd /workspaces/ns-505-deploy
git rev-parse HEAD                 # must print <commit>
git status --short                 # must print nothing
cd apps/web && npm ci && npm run version:status && npm run build      # default build: no NORTHSTAR_CSP, no NORTHSTAR_O2_GATE
cd ../worker && npm ci
npx wrangler login                 # see §1 for the Codespaces redirect
npx wrangler deploy --dry-run      # only env.DB, env.ASSETS, BFF_MODE "off", PUBLIC_ORIGIN, every other NORTHSTAR_ variable ""
npx wrangler deploy --message "NORTHSTAR 5.0.5.2 Stage A"
```

3. **Owner passphrase hash** (same terminal, in `apps/worker`):
   - Run `npm run owner:hash`. It reads the passphrase twice without echo; use at least 12 characters (longer is better; see review RR-01).
   - Then `npx wrangler secret put NORTHSTAR_OWNER_PASSPHRASE_HASH`, paste the printed line at the prompt, and run `clear`.
   - No `\$` escaping is needed with `secret put`. Escaping is needed only in files passed with `--env-file`. wrangler 4.171 reads `.dev.vars` without expansion.
   - Or use the dashboard: Workers & Pages → `northstar-505` → Settings → Variables and Secrets → Add, type **Secret**.
4. **Server secret** `NORTHSTAR_BFF_SECRET`: Claude sets it from its environment (it works there), piped to `wrangler secret put` and never displayed. If you set it yourself, generate 32 random bytes in base64url (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`) and keep no other copy. Changing it later invalidates sealed Canvas tokens and audit client tags.

### Stage A live verification (the owner, on the deployed address)

Record each as passed or failed, with the date, in the tracker. Do not paste cookies or secrets.

| # | Check | Expected |
|---|---|---|
| A-1 | Open `https://…/api/northstar/v1/health` | `{"worker":"northstar-505","version":"<the deployed version, 5.0.5.2>","ok":true}` |
| A-2 | Response headers on `/` (browser developer tools) | `x-frame-options: DENY`, `strict-transport-security`, `referrer-policy: no-referrer`, the CSP |
| A-3 | Open the app; then Settings | NORTHSTAR loads and the device's own data works without signing in. Settings → "NORTHSTAR server connected · Version … · sign in for Canvas and AI" (5.0.5.2) |
| A-4 | The Canvas page (`/integrations/canvas`) or the AI Workspace (`/ai`), signed out | "Sign in to this NORTHSTAR server"; nothing reaches Canvas or a model |
| A-5 | Sign in with a wrong passphrase 5 times | The 6th attempt is refused for about 15 minutes (429), even with the right passphrase |
| A-6 | Sign in correctly (after the window) | Signed in. Canvas says it is not configured. AI is off with its reasons and "0 of 9,000 Neurons used" |
| A-7 | `GET /api/northstar/v1/owner/audit` while signed in (from the app's origin, with the `x-northstar-bff: 1` header) | Sign-in events with HMAC client tags; no passphrase, no address |
| A-8 | Sign out, then reload | Signed out; the same audit request answers 401 |
| A-9 | iPad Safari, and the installed PWA, on the deployed address | Loads; sign-in works; offline reopen works for stored data. **Owner-only check** (Claude cannot do it) |

## 3. Stage B: live model-qualification tests

Only after **both** the zero-spend verification is recorded and the owner has authorized live model tests.

1. Add the AI binding to `wrangler.jsonc`: `"ai": { "binding": "AI" }`.
   - **Do not add a `gateway`.**
   - **Do not run `wrangler dev` with this binding.** In local development an AI binding calls the real account.
2. In `vars`:
   - `NORTHSTAR_AI_ZERO_SPEND_VERIFICATION`: the recorded reference (a short label such as "verified 2026-12-10", never an account detail);
   - `NORTHSTAR_AI_MODEL_TESTS_AUTHORIZATION`: the owner's authorization reference;
   - `NORTHSTAR_AI_MODEL` stays `""`. No model is qualified yet, so `/ai/respond` stays closed.
   - Optionally set a lower `NORTHSTAR_AI_DAILY_NEURON_CAP`. A higher value is clamped to 9,000.
3. Deploy, then run from `apps/worker`:
   ```
   node scripts/model-qualification.mjs --url https://northstar-505.<subdomain>.workers.dev --authorization "<reference>" [--model <candidate id>]
   ```
   - It reads the passphrase without echo.
   - It refuses to run unless the Worker reports the verification, the authorization and the binding.
   - It runs the six cases (Q1–Q6) per candidate, each under the same daily cap and ledger.
   - It writes a local JSON report. **Running every candidate consumes Neurons.** The Worker refuses beyond the cap; testing one model per day with `--model` keeps well inside it.
4. Check the Cloudflare dashboard's Workers AI usage for the day. It should agree with the report's measured Neurons, within rounding.
5. Remove `NORTHSTAR_AI_MODEL_TESTS_AUTHORIZATION` (set it to `""`) and redeploy when the tests are done.

## 4. Stage C: AI for the owner

1. Give Claude the JSON report (it holds no secrets) and the owner's decision naming the model.
2. Claude records the decision and changes that model's registry entry to `qualified`, with the authorization, date, measured Neurons per request and median latency. That change goes through a reviewed commit and a full qualification.
3. Set `NORTHSTAR_AI_MODEL` to that model id and deploy.
4. **Live verification:**
   - The AI Workspace says "AI is available" and names the model.
   - One question without context gets a labelled answer, and the usage line increases.
   - Selecting a course shows the categories and sources before sending.
   - Grades and notes switch off after the request.
   - At the cap (or a temporarily lowered cap) the refusal is "Today's free AI allowance in NORTHSTAR is used up".
   - The dashboard's usage matches NORTHSTAR's within rounding.

If no candidate qualifies, stop here: AI stays unavailable and says so (Addendum §9).

## 5. Stage D: real Canvas (read-only)

Only after the **NSX-027 written authorization** is recorded.

1. The school issues a developer key. The redirect URI is `https://northstar-505.<subdomain>.workers.dev/api/northstar/v1/oauth/callback`. The scopes are the read-only `url:GET|…` entries in `apps/web/server/bff/canvas-allowlist.ts`, and nothing else.
2. `npx wrangler secret put NORTHSTAR_CANVAS_CLIENT_SECRET`.
3. In `vars`:
   - `NORTHSTAR_BFF_MODE: "canvas"`;
   - `NORTHSTAR_CANVAS_ORIGIN` (the school's Canvas address);
   - `NORTHSTAR_CANVAS_CLIENT_ID`;
   - `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD` (the recorded NSX-027 reference);
   - optionally `NORTHSTAR_CANVAS_RESOURCES` to enable fewer resources.
4. Deploy. Then sign in to NORTHSTAR, open the Canvas page (`/integrations/canvas`), choose Connect, and approve on Canvas's own screen.
5. **Live verification:**
   - The profile and course list match Canvas.
   - Every read is a GET from the allowlist (the audit shows failed reads only).
   - Disconnect removes the session.
   - Nothing is written to Canvas.
   - Announcements and discussions remain links or "unavailable" (D-503-01).

## 6. Rollback and switching off

| To | Do |
|---|---|
| Turn AI off at once | Set `NORTHSTAR_AI_MODEL` to `""` (or remove the `ai` binding) and deploy. Every AI route answers "unavailable" |
| Turn Canvas off | Set `NORTHSTAR_BFF_MODE` to `"off"` and deploy. Optionally `npx wrangler secret delete NORTHSTAR_CANVAS_CLIENT_SECRET` |
| End every owner session | `npx wrangler d1 execute northstar-505 --remote --command "DELETE FROM owner_sessions"` |
| Go back to the previous Worker version | `npx wrangler rollback` (see `npx wrangler rollback --help` for the installed version) |
| Remove the Worker entirely | `npx wrangler delete` from `apps/worker`. The D1 database remains until `npx wrangler d1 delete northstar-505`; export it first with `npx wrangler d1 export northstar-505 --remote --output <file>` if wanted |

None of these touches the frozen 4.4 Worker or the owner's data stored on their devices.

## 7. Not included, by decision

- **Scheduled cleanup.** There is no `scheduled` handler. Expired sessions, old rate-limit rows, audit rows older than 90 days and BFF sessions older than 30 days are removed at each successful sign-in. A cron trigger would need new code and a decision.
- **Custom domain or DNS changes.**
- **A personal-access-token path** (Addendum §3, not approved).
- **Any AI Gateway or paid model.**
