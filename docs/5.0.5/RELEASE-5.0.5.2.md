# NORTHSTAR 5.0.5.2: backend connectivity, development backend and deployment status

**Release identity.** Application **5.0.5.2**: the next version after 5.0.5.1, which was frozen at `63412d6` (docs/VERSIONING-POLICY.md). The Worker keeps its name, `northstar-505`.

**Authorization.** The owner's "NORTHSTAR 5.0.5 — Backend Connectivity, Cloudflare Deployment & Full Integration Completion" assignment (2026-12-07, OWNER-DECISION-REGISTER-5.0.5.md).

**Boundaries kept:**
- Canvas stays behind NSX-027.
- AI stays behind the zero-spend verification and the model-test authorization.
- The Cloudflare token's permissions were not changed.
- No other Worker, route, domain or DNS record was touched.

## 1. What 5.0.5.2 changes

| Area | Change | Where |
|---|---|---|
| Server status | A **"NORTHSTAR server"** status, derived only from the server's answers (`GET /health`, then `GET /owner/session`):<br>• connected, with its version;<br>• signed in, or sign-in required, or sign-in not set up;<br>• no server at this address;<br>• unreachable;<br>• unexpected answer.<br>A server running a different version from the app says so ("reload to update"), so a stale installed PWA is visible. The status is always shown in **Settings**, and also in the optional dashboard card "Connections & AI". It is re-checked when the device comes back online | `src/domain/server-status.ts`, `src/domain/provider-transport.ts` (`health()`), `src/workspaces/ServerStatus.tsx`, `ServicesCard.tsx`, `App.tsx` (Settings) |
| Development backend | `npm run dev:server` (in `apps/web`):<br>• runs the `northstar-505` Worker in the **local** Cloudflare runtime, with its own persistent local D1 (`apps/worker/.wrangler/dev-state`), the simulated provider, and AI off;<br>• starts Vite with `NORTHSTAR_DEV_BACKEND`, which forwards **only** `/api/northstar/v1` to that Worker.<br>The app therefore runs the same same-origin code in development, in Codespaces and on the deployed Worker | `apps/web/scripts/dev-with-server.mjs`, `apps/web/server/dev-backend.ts`, `vite.config.ts`, `apps/worker/scripts/dev-server.sh` |
| Development isolation | `NORTHSTAR_DEV_BACKEND` must be a loopback `http://127.0.0.1:<port>` or `http://localhost:<port>`. Anything else, including the `workers.dev` address, stops Vite at start-up.<br>Every development and local-qualification wrangler call is `--local`. A test fails if any Worker script uses `--remote`.<br>Vite's development CORS default is switched off when the backend is used, so development sends no CORS headers, as production doesn't | `server/dev-backend.test.ts`; `apps/worker/test/worker.test.ts` |
| Development sign-in | `npm run dev:owner` (in `apps/worker`) stores a **development** passphrase, as its hash only, in `apps/worker/.wrangler/dev-server.env` (ignored by Git, mode 600), with a random development server secret. It is deliberately not `.dev.vars`: the Worker test harness reads `.dev.vars`, and a local passphrase changed what a test saw (found and fixed during this work) | `apps/worker/scripts/dev-vars.mjs` |
| Codespaces | `postCreateCommand` also installs `apps/worker` | `.devcontainer/devcontainer.json` |
| Version tooling | `npm run version:bump` now also updates the Worker lockfile's `packages[""].version`. It missed that field before, and the version check caught it | `apps/web/scripts/app-version.mjs` |

**Unchanged:**
- the Worker's API, authentication, rate limits, audit and D1 schema (still migrations 0001 and 0002, no new migration);
- the Canvas allowlist;
- the AI gates;
- the deployed configuration: `wrangler.jsonc` is identical to `63412d6`.

### Frontend and backend: how they connect (all environments)

| Launch | App served by | API reached at | Backend | Data |
|---|---|---|---|---|
| `npm run dev` | Vite | — | none. The app says "No NORTHSTAR server at this address" | browser only |
| `npm run dev:server` (computer or Codespaces) | Vite (5173) | same origin, forwarded to `127.0.0.1:8787` | local Worker (local runtime) | browser, plus local D1 for sessions and audit |
| Deployed | `northstar-505` Worker | same origin | deployed Worker | browser, plus deployed D1 for sessions and audit |
| Installed iPad PWA | the deployed Worker's origin (service worker never caches `/api/`) | same origin | deployed Worker | as deployed |

- **One API base.** `BFF_BASE_PATH` (`/api/northstar/v1`), relative to the page's own origin. No environment variable can point the app at another host, so there is no URL to misconfigure and no credential in the bundle.
- **Requests.** All go through `provider-transport.ts`, the only module allowed to make network requests (architecture guard). They are same-origin, carry the custom header, and stop after a 30-second timeout. Errors are typed (offline, timeout, unauthorized, owner sign-in, unavailable, malformed). The academic data on the device keeps working whatever the server state.

### Running the development backend

```
cd apps/worker && npm ci          # once (the Codespace does this itself after a rebuild)
npm run dev:owner                 # once: a DEVELOPMENT passphrase, not the production one
cd ../web && npm run dev:server   # Codespaces: open the forwarded 5173 address
```

## 2. Evidence (development backend, before qualification)

All of this was on 2026-12-07 in Claude's container. The development passphrase was a test value; local D1 only.

**Through Vite (`localhost:5173`):**
- `/health` reported `northstar-505`.
- Signed out, the owner session said `configured:true, authenticated:false`, and the AI and Canvas routes answered 401.
- A wrong passphrase got 401. The right one got 200 and an HttpOnly cookie, and the session then said `authenticated:true`.
- AI status: off, with its three reasons: no zero-spend verification, no binding, no qualified model.
- Canvas: the simulated provider, labelled as such.
- The audit log recorded the failure and the success.
- A cross-site request got 403, and a request without the header got 403.
- **No `access-control-*` header**, after the CORS fix.
- Logout got 200, and the audit then answered 401.

**Earlier test runs** were kept in the persistent local D1, so the local database persists across restarts.

**In the browser** (Playwright, Chromium emulating "iPad Pro 11 landscape"; not a physical iPad):
- Settings showed "NORTHSTAR server connected · Version … · sign in for Canvas and AI".
- Signing in on the Canvas page worked, and the session survived a reload.
- Settings then showed "signed in", and the AI page said "AI is unavailable" with the server's reasons.
- No page errors.

Full qualification: `985989e`, **ALL STEPS PASSED** (`evidence/QUALIFICATION-5.0.5.2.md`). The code commit `ab16147` failed one stale-literal test first, fixed in `985989e`.

## 3. Deployment of `northstar-505`: what happened, and the root cause

1. **The approved 5.0.5.1 commit `63412d6` was built** from a clean checkout. The build identity was the right commit, with no local changes. The final dry-run listed only `DB`, `ASSETS`, `BFF_MODE "off"`, `PUBLIC_ORIGIN`, and empty Canvas and AI variables.
2. **`wrangler deploy` failed while uploading the static files.** Every `POST /accounts/…/workers/assets/upload` got **401 Unauthorized**, and Cloudflare then throttled the retries (code 971).
3. **Root cause (proven).** This cloud environment gives the Cloudflare API token to its egress proxy as a network secret. The proxy **replaces the Authorization header of every request to `api.cloudflare.com`**. A request with no header, the placeholder, a deliberately wrong value, or a JWT-shaped value is answered "active" by `/user/tokens/verify` in each case.
   - Static-file upload is the one Cloudflare call whose Authorization header must carry the **upload token** issued by the upload session, not the API token. It therefore always arrives with the API token, and Cloudflare refuses it.
   - **More permissions on the token cannot fix this**, and none were requested.
   - Calls that use the API token, such as D1, secrets, settings and listings, work from this environment. A deploy whose static files have not changed skips the upload, so it should also work from here.
4. **Side effect, recorded truthfully.** Wrangler's upload-session call created the Worker object `northstar-505` (2026-12-07 10:33:48Z) **before** the upload failed.
   - The object has no versions, code, bindings or deployment, and its `workers.dev` address is disabled. That is why its address answered Cloudflare error 1042, and why it appears in the dashboard.
   - It was left in place: the next successful deploy fills it. No other Worker changed. All five were compared with a baseline taken before the deploy.
   - A first report wrongly said "nothing was created". It had checked only the scripts list, which does not show a Worker without versions.
5. **The first deploy therefore needs the owner's own wrangler session.** That means a Codespace or computer with `wrangler login`, not this environment (§5).

## 4. Integration status

| Integration | Implemented | Verified | Blocked by |
|---|---|---|---|
| NORTHSTAR server (Worker, D1 binding, sessions, audit, rate limits) | Yes | Local runtime (Worker tests, journeys J99–J103, J108, development backend above). D1 `northstar-505` exists, with 0001 and 0002 applied and no rows | **Deployment** (§5, step 1) |
| Owner authentication | Yes | Local (tests and journeys); development backend in a browser | Deployment, then `NORTHSTAR_OWNER_PASSPHRASE_HASH` (owner, §5) |
| Canvas OAuth (confidential-client authorization-code flow with a one-time `state` value, sealed tokens with AES-256-GCM in D1, refresh, revocation on disconnect, GET-only allowlist, sync engine with freshness, cross-listed, archived and access-loss handling from 5.0.1–5.0.4) | Yes | Simulated provider only (journeys, Worker tests). **No real Canvas request has been made, and Canvas is not connected** | **NSX-027 written authorization** and a school-issued developer key (CANVAS-AUTHORIZATION-REQUEST-5.0.5.md) |
| AI (Workers AI only; registry and allowlist; server-side model restriction; 9,000-Neuron daily cap with atomic upper-bound reservation, failing closed; per-session rate limit; privacy controls; usage reporting) | Yes | Local, with a test-only fake model. **No inference has been made** | **Zero-spend verification** (owner checklist Z-1–Z-6). The account plan cannot be read with this token, and Billing:Read was deliberately not requested. Then the model-test authorization, Stage B qualification, and the owner's choice of model |

**Facts on the AI side checked with the existing token:**
- No other Worker on the account has a Workers AI binding, so nothing else consumes the free daily allocation.
- The Workers AI free allocation is shared by the whole account.
- NORTHSTAR's cap (≤ 9,000 of the 10,000 daily Neurons) bounds only NORTHSTAR's own use. On **Workers Paid**, usage above the free allocation would be billed. That is why Z-1 (the plan) must be confirmed before any inference.

## 5. Remaining owner actions, in order

1. **Superseded (2026-12-07):** deploy through GitHub Actions instead of a Codespace terminal. Set up the GitHub environment `northstar-505` once, then approve the deployment run (IPAD-FIRST-WORKFLOW-5.0.5.md, Part A). The application code deployed is 5.0.5.2, unchanged from `985989e`.
2. **Set the owner passphrase** as the environment secret `NORTHSTAR_OWNER_PASSPHRASE` (same document, Part C). The deployment stores only its hash.
3. **Tell Claude.** Claude then, from its environment:
   - sets `NORTHSTAR_BFF_SECRET` without displaying it;
   - runs the live checks A-1 to A-8;
   - confirms that the other Workers, routes and DNS are unchanged;
   - records the results.
4. **AI, when wanted:** complete ZERO-SPEND-VERIFICATION-5.0.5.md §2 (Z-1 to Z-6) in the dashboard and give Claude the answers (no secrets).
5. **Canvas, when wanted:** obtain the NSX-027 written authorization and the developer key (CANVAS-AUTHORIZATION-REQUEST-5.0.5.md).
6. **On the iPad:** check A-9 (Safari and the installed PWA) on the deployed address.
