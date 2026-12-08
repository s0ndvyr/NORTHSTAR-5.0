# NORTHSTAR 5.0.5: iPad-first development and deployment

**What this is.** The way NORTHSTAR 5.0.5 is built, tested and put online from an iPad Pro using Safari: GitHub, Cloudflare's dashboard and the app itself. No terminal, no hidden password prompt and no list of forwarded ports.

**Authorization.** The owner's "NORTHSTAR 5.0.5 — iPad-First Development Transformation, Automated Deployment & Live Acceptance" assignment of 2026-12-07 (OWNER-DECISION-REGISTER-5.0.5.md). It is a workflow change within 5.0.5, not a new version.

**Application version.** Still **5.0.5.2**. The application code is identical to the qualified commit `985989e`: the version check reports the same frozen fingerprint `sha256:33e16157…`.

| Who | Does what |
|---|---|
| Claude | Writes and tests the code, pushes it to the development branch, and reads the results of GitHub's checks |
| GitHub Actions | Qualifies every push, and deploys after the owner approves |
| Cloudflare | Hosts the app and its server: the Worker `northstar-505` and its D1 database `northstar-505` |
| The owner | Configures secrets once, approves deployments, and tests on the iPad. Everything is done in Safari |

## The addresses

| Purpose | Address | Data |
|---|---|---|
| **The real app, for testing on the iPad** | **https://northstar-505.s0ndvyr.workers.dev** | Your academic data stays on the iPad, in Safari's or the installed app's storage for this address. The server (D1 `northstar-505`) holds only sign-in sessions, the security audit, rate limits and, later, Canvas tokens and AI usage counts |
| Development preview in a Codespace (optional) | the forwarded port labelled **"NORTHSTAR app (open this one)"**, `https://<codespace>-5173.app.github.dev` | Separate browser storage, because it is a different address. A local development server with its own local D1, inside the Codespace. It can never reach the deployed server: the development backend accepts only a `127.0.0.1` or `localhost` address, and the deployed Worker refuses requests from other sites |

**Demo data versus your own data.** A new install opens the illustrative **demo workspace**. Settings → Workspace says "Open now: Demo workspace" and explains it. "Start your personal workspace" keeps your own courses apart: the demo is archived and nothing is copied. Settings → **NORTHSTAR server** shows which server the app is talking to, its version, and whether you are signed in. These are answers from the server itself, never assumptions.

## Part A: one-time set-up in GitHub (Safari)

You need to do this once, in about ten minutes. Nothing here is typed into a terminal or into a chat.

### A-1. Create the deployment environment, with your approval required

1. Open **github.com/s0ndvyr/NORTHSTAR-5.0** → **Settings** → **Environments** → **New environment**. Name it exactly `northstar-505` → **Configure environment**.
2. Tick **Required reviewers**, add yourself (`s0ndvyr`), and tap **Save protection rules**.
3. Under **Deployment branches and tags**, choose **Selected branches and tags** → **Add deployment branch or tag rule**. Enter `claude/northstar-5-0-1-impl-re525z` → **Add rule**.

Why this matters: the deploy workflow checks this rule before every deployment. If the environment is missing or has no required reviewer, it **stops without deploying**, and says so on the run page. Because of this rule, nothing ever goes live without your tap on **Approve and deploy**.

### A-2. Add the Cloudflare token as an environment secret

Still on the `northstar-505` environment page, find **Environment secrets** → **Add environment secret**.

| Name | Value | Required |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | A Cloudflare API token, created as below | **Yes** |
| `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare account ID: Cloudflare dashboard → **Workers & Pages** → **Account details** on the right → copy **Account ID** | Recommended. Without it, the workflow finds the single account the token can reach |
| `NORTHSTAR_OWNER_PASSPHRASE` | Your owner passphrase, 12+ characters (Part C) | When you want to sign in |

**The token.** Use the token you already gave Claude's environment if you still have its value. Cloudflare shows a token's value only once. If you don't have it, create a second token with **exactly the same permissions**, no more:

1. Cloudflare dashboard → your profile icon → **My Profile** → **API Tokens** → **Create Token** → **Create Custom Token** → **Get started**.
2. Name it `NORTHSTAR 505 GitHub Actions`.
3. Permissions (four rows):
   - Account · **Workers Scripts** · Edit
   - Account · **D1** · Edit
   - Account · **Account Settings** · Read
   - User · **User Details** · Read
4. Account Resources: Include · your account. Client IP filtering: leave empty (GitHub's runners have changing addresses). TTL: optional.
5. **Continue to summary** → **Create Token** → copy the value **directly into the GitHub secret field**. Do not paste it anywhere else.

**Already-existing repository secrets.** The repository may already have secrets named `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` at the repository level, from the frozen 4.4 bridge workflow. An environment secret with the same name takes precedence in the `northstar-505` environment, so northstar-505 uses its own token.

### A-3. Start the first deployment

1. Open **Actions** → **NORTHSTAR 505 — Qualify and deploy** → the **newest** run → **Re-run all jobs**.
   - The run already there stopped at "OWNER ACTION REQUIRED", because the environment didn't exist yet.
   - Any later push from Claude also starts a new run.
2. Wait for **Qualification** (about 12 minutes). The run then shows **Waiting for review: northstar-505 needs approval**.
3. Tap **Review deployments** → tick `northstar-505` → **Approve and deploy**.
4. When it finishes, the run page shows the **owner acceptance report** (Part D).

**Which run to re-run.** Always the **newest** run of this workflow. A run, including a re-run of it, always qualifies and deploys **its own commit**: the one shown at the top of the run page, which can be older than the branch's newest commit. Runs started before 2026-12-08 use the earlier workflow. That version checked out the branch's newest commit on a re-run, so it fails the preview-identity check (fixed; see evidence/GITHUB-ACTIONS-5.0.5-IPAD-WORKFLOW.md). Don't re-run those runs.

**Deploying again later** works the same way: a push from Claude, or **Re-run all jobs** on a run, then **Approve and deploy**. To skip a deployment, tap **Reject**, or do nothing; an unapproved run waits and then expires.

The **Run workflow** button: GitHub shows it only for workflows that are on the default branch (`main`). This workflow lives on the development branch, because nothing may be merged into `main` without your authorization. Until then, use **Re-run all jobs**.

## Part B: what the two workflows do

**Workflow A, "NORTHSTAR Web Qualification".** It runs on pull requests, and as the first job of every deployment. These are the project's own scripts, in the same order as `apps/web/scripts/qualify.sh`:
- install from the lockfiles, typecheck, the architecture guard, the version check, the tooling self-test and the production dependency audit;
- the 480 domain tests, the build and the bundle budget;
- the browser journeys in three builds (default, CSP enforced, O-2 gate closed);
- for the Worker: install, typecheck, production audit, **D1 migrations applied in order to an empty local database**, a dry-run bundle, the tests in the local Cloudflare runtime, and the journeys with the app served by the local Worker.

Canvas is the **simulated** provider in these tests, and AI is a test-only fake. The run page has a table of every step, its result and counts, and, for a failure, what it means.

**Workflow B, "NORTHSTAR 505 — Qualify and deploy"** (only the branch `claude/northstar-5-0-1-impl-re525z`, only the target `northstar-505`):

1. **Qualification.** Workflow A on exactly this commit. If any step fails, nothing below runs.
2. **Approval rule check.** It stops unless the environment `northstar-505` has Required reviewers (A-1).
3. **Deploy**, after your approval:
   - the token is present (otherwise "OWNER ACTION REQUIRED");
   - production build;
   - the **configuration guard**: Worker `northstar-505`, D1 `northstar-505` with the recorded id, workers.dev only, no route or custom domain, no extra binding, Canvas off, no AI binding, no AI setting;
   - a snapshot of the account's other Workers;
   - a **read-only** check of the deployed database. A pending migration stops the deployment, because applying one needs your separate authorization;
   - `wrangler deploy`;
   - `NORTHSTAR_BFF_SECRET`, created randomly if missing (never shown);
   - the owner passphrase hash, if `NORTHSTAR_OWNER_PASSPHRASE` is set (Part C);
   - the **live checks**;
   - a confirmation that **no other Worker changed**;
   - the owner acceptance report.

**Why GitHub Actions fixes the earlier 401.** Claude's cloud environment sends every request to `api.cloudflare.com` through a proxy that replaces the `Authorization` header with the saved API token. Cloudflare's static-asset upload needs a different, short-lived upload token in that header, so it was always refused (RELEASE-5.0.5.2.md §3). GitHub's runners have no such proxy: wrangler sends the upload token unchanged. **This becomes proven only when the first deployment succeeds.**

## Part C: owner sign-in (production)

| Question | Answer |
|---|---|
| Where you configure it | GitHub → Settings → Environments → `northstar-505` → environment secret `NORTHSTAR_OWNER_PASSPHRASE`. You type it once, in GitHub's secret field. It is never typed in a terminal and never sent in a chat |
| How the hash is made | By the next deployment run, with the project's existing `apps/worker/scripts/hash-passphrase.mjs`: PBKDF2-SHA-256, 100,000 iterations, random 16-byte salt. The passphrase goes in on standard input. Neither it nor the hash is printed, and both are masked in the log |
| Where it is stored | On Cloudflare, as the Worker secret `NORTHSTAR_OWNER_PASSPHRASE_HASH`: **the hash only**. The plaintext stays in your GitHub environment secret (encrypted, write-only) until you delete it. You can delete it after a successful run: later deployments keep the Worker's existing hash when the GitHub secret is absent |
| How it is verified | The report's **Owner authentication** row says LIVE VERIFIED when the server reports sign-in configured and refuses a deliberately wrong passphrase (live check A-5) |
| How to test the session | On the iPad: Settings → NORTHSTAR server → **Server sign-in** → enter the passphrase → Settings shows "signed in" → reload the page and it still says "signed in" (the session lasts 30 days) → sign out |
| How to rotate it | Set a new value for `NORTHSTAR_OWNER_PASSPHRASE` and run a deployment again. **Sessions already signed in stay valid** until they expire or you sign out on that device, so sign out everywhere after a change |
| What it does not do | Signing in does not turn on Canvas or AI. They have their own gates. There is no public registration endpoint |

The 5 failed attempts per 15 minutes limit stays in place. Each deployment's live check uses one deliberately wrong attempt.

## Part D: the owner acceptance report

Each deployment run ends with a table on its run page. Each line has **one** status:

| Status | Meaning |
|---|---|
| IMPLEMENTED | Built, but not exercised in this run |
| TESTED | Passed in this run on GitHub's runner, without the live server |
| DEPLOYED | Uploaded to Cloudflare in this run |
| LIVE VERIFIED | Checked against the deployed address in this run |
| OWNER ACTION REQUIRED | Waiting for you; the report says exactly what to do |
| BLOCKED | Waiting on an outside authorization (Canvas) or a stopped precondition |
| NOT YET TESTED | Not tested yet; for example, the physical iPad |
| FAILED | It ran and did not pass; the report says what that means |

**Rows:**
- commit and version;
- qualification and build;
- the configuration guard and the database migrations;
- the deployment and the server secret;
- the live health check, app and assets, security headers, API access rules, D1 binding and owner authentication;
- the other Workers being unchanged;
- Canvas, AI, and the iPad.

## Part E: testing on the iPad

Do this once the report says the deployment is DEPLOYED and the health check is LIVE VERIFIED.

1. **Open** https://northstar-505.s0ndvyr.workers.dev in Safari. NORTHSTAR's dashboard appears.
2. **Server status:** go to Settings → **NORTHSTAR server**. It should say "NORTHSTAR server connected · Version 5.0.5.2", plus either "sign in for Canvas and AI" or, before Part C, "owner sign-in is not set up on this server".
3. **Sign in:** tap **Server sign-in**, enter the passphrase, and confirm "Signed in to this NORTHSTAR server". Back in Settings, the status says "signed in".
4. **Reload** (pull down, or the reload button). Settings still says "signed in".
5. **Navigate:** Dashboard, Courses, Assignments, Calendar, Resources, Study Lab, AI, Settings, and back. Each page opens; nothing shows an error.
6. **Canvas status** (Canvas page): Canvas is not configured on this server, and there is no connect button that reaches Canvas. That is correct for Stage A.
7. **AI status** (AI page): "AI is unavailable", with the server's reasons. That is correct.
8. **Install the app:** Share → **Add to Home Screen** → open NORTHSTAR from the Home Screen. Repeat steps 2 to 5 in the installed app. The installed app has its own storage, so sign in there separately.
9. **Offline:** turn on Airplane Mode and open the installed app. Your device data still shows, and Settings says the server is unreachable. Turn Airplane Mode off; the status returns to connected.
10. **Sign out:** on the Canvas page, tap **Sign out of this server**, then confirm Settings no longer says "signed in".

**Report back** which steps passed, and a screenshot of anything wrong, without the passphrase. Until you do, iPad compatibility is **NOT YET TESTED**: Claude's checks run Chromium emulating an iPad, not a real iPad.

## Part F: development in a Codespace, without a terminal (optional)

You only need this to try changes before they are deployed. Day-to-day, Claude develops and GitHub qualifies.

1. **Once:** GitHub → your profile → **Settings** → **Codespaces** → **Secrets** → **New secret**.
   - Name: `NORTHSTAR_DEV_OWNER_PASSPHRASE`.
   - Value: a **development** passphrase, 12+ characters, **not** your production one.
   - Repository access: `s0ndvyr/NORTHSTAR-5.0`.
   
   The Codespace creation page also offers this secret, because the dev container declares it.
2. Open the repository → **Code** → **Codespaces** → create one on `claude/northstar-5-0-1-impl-re525z`, or open the existing one.
3. Wait for the notification about port **5173, "NORTHSTAR app (open this one)"**, or open the **Ports** tab and open that one row. It is the only forwarded port: the app and its local server are both behind it.
4. Sign in with the **development** passphrase. The app runs with a local server, a local D1, the simulated Canvas provider (labelled as such), and AI off.

To restart it, use the Command Palette → **Codespaces: Rebuild Container**, or just stop and start the Codespace. The app starts by itself each time (log: `/tmp/northstar-dev.log`).

If you change the Codespaces secret, restart the Codespace; the new hash is picked up at start.

## Part G: Canvas, what is still needed (nothing is connected)

The Canvas code is already present and has been tested with the simulated provider only:
- the confidential-client authorization-code flow with a one-time `state`;
- the callback;
- AES-256-GCM sealed tokens in D1;
- refresh, and revocation on disconnect;
- a GET-only allowlist for courses, assignments, submissions with grades and feedback, modules, pages and calendar;
- sync freshness.

To connect it, NORTHSTAR needs **from your school**, none of it typed into chat:

1. **The NSX-027 written authorization** for this use (CANVAS-AUTHORIZATION-REQUEST-5.0.5.md).
2. **The institution's Canvas address**, for example `https://<school>.instructure.com`.
3. **A school-issued developer key**: a client ID (not secret) and a client secret. The secret would go in Cloudflare → Workers & Pages → `northstar-505` → Settings → **Variables and Secrets** → Add → Type **Secret** → `NORTHSTAR_CANVAS_CLIENT_SECRET`, typed in the browser.
4. **Owner approval of Stage B.** It changes the configuration guard and `wrangler.jsonc` deliberately.

Until then, Canvas is **BLOCKED**, and NORTHSTAR never claims to be connected.

## Part H: AI, what is still needed (nothing runs)

The AI code is present:
- Workers AI only;
- an allowlist and a server-side model restriction;
- a daily cap of at most 9,000 Neurons, with an atomic reservation that fails closed;
- a per-session rate limit, privacy controls and usage reporting;
- no fallback model, and no paid provider.

It is unavailable, and it stays so until the zero-spend checks **Z-1 to Z-6** in ZERO-SPEND-VERIFICATION-5.0.5.md are confirmed by you in the Cloudflare dashboard. The most important one is **Z-1: the account plan**. On Workers Free, use above the free 10,000 daily Neurons is refused. On **Workers Paid**, it is **billed**, and the 9,000 cap bounds only NORTHSTAR's own use.

The token cannot read the plan, and no billing permission was requested. Paid inference stays technically impossible:
- there is no AI binding;
- the configuration guard refuses one;
- there is no model.

## What Claude can and cannot see

Claude can:
- push to the development branch;
- read every check's status and the annotations the workflows write (results, counts, failure explanations);
- run the live checks against the deployed address.

Claude cannot:
- see or set GitHub secrets;
- start or approve a workflow run;
- open the full Actions logs. Claude's environment refuses those GitHub paths, which is why the workflows write their results as annotations.

It also cannot deploy static files to Cloudflare itself (Part B).
