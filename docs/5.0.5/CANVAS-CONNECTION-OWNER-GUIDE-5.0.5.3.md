# NORTHSTAR 5.0.5.3: connecting real Canvas (owner guide)

**Status (2026-12-08):**

| Item | Status |
|---|---|
| Code | complete; automated tests passed (simulated Canvas only) |
| Institutional authorization (NSX-027) | **not obtained** |
| Developer key | **not issued** |
| Production connection | **not verified** |
| Real academic sync | **not verified** |
| iPad acceptance | **not done** |

Production runs **Stage A**, with Canvas off, and stays there until Part D.

This guide lists everything that only you, or your school, can do. It says what each step is, why it is needed, where to do it, and whether it is safe to do now. Nothing in it needs a terminal or a Codespace, and **nothing asks you to type a password or a secret into a conversation with Claude.**

## Summary

| # | What | Who | Safe to do now? |
|---|---|---|---|
| A | Send the written-authorization request (NSX-027) | You, to your district | **Yes** |
| B | Ask the district's Canvas administrator for a developer key | You ask; the administrator creates it | **Yes** (send it with A) |
| C | Store the developer key's secret in GitHub | You, on GitHub | Only after the key exists. It is harmless at Stage A: unused until Part D. |
| D | Tell Claude the four non-secret values; Claude switches the configuration to Stage D | You and Claude | **Only after A is answered in writing** |
| E | Approve the deployment, connect Canvas on the iPad and check the data | You | After D |

---

## A. Written authorization (NSX-027)

**What.** Written confirmation from your district that this personal, read-only use of the Canvas API on your own student account is permitted.

**Why.** NORTHSTAR's Canvas gate stays closed without it, and the deployment guard refuses a Canvas configuration that has no NSX-027 reference. It is also the district's decision, not NORTHSTAR's.

**Where.** By email or your district's request process. `CANVAS-AUTHORIZATION-REQUEST-5.0.5.md` has:
- who to ask (§1);
- what to ask for (§2);
- the exact read-only list (§3);
- the request text to send (§4).

The redirect address that document said would be "known later" is now known; use it in the request:

```
https://northstar-505.s0ndvyr.workers.dev/api/northstar/v1/oauth/callback
```

**Contact the institution?** Yes. This step is entirely theirs.

**When a reply arrives.** Tell Claude a short reference, for example `NSX-027 2026-12-15 district LMS admin email`. Do not paste the email itself if it contains personal details. The reference must contain `NSX-027` and may use only letters, digits, spaces and `. _ : # / -` (3–120 characters).

## B. The Canvas developer key (the administrator creates it)

**What.** A Canvas **API developer key**. It gives NORTHSTAR a Client ID and a secret Key.

**Why.** Canvas only lets a third-party app ask a student to "Authorize" through such a key. **A student cannot create one.** A personal access token is **not** a substitute and is not supported.

**Who and where.** Your district's Canvas administrator, in Canvas: **Admin › (your district's account) › Developer Keys › + Developer Key › + API Key**. The labels can differ slightly between Canvas versions. Ask them to set:

| Setting | Value |
|---|---|
| Key Name | `NORTHSTAR (read-only, student: <your name>)` |
| Owner Email | yours, or theirs |
| Redirect URIs | `https://northstar-505.s0ndvyr.workers.dev/api/northstar/v1/oauth/callback` (exactly this, one line) |
| Client type (if shown) | **Confidential**. NORTHSTAR keeps the secret on its server and also sends PKCE (S256), so no PKCE setting is needed. |
| **Enforce Scopes** | **On**, with exactly the 12 `url:GET|…` scopes listed in `CANVAS-AUTHORIZATION-REQUEST-5.0.5.md` §3, and nothing else |
| **Allow Include Parameters** | **On**. NORTHSTAR's read-only requests use `include[]` (course term and teachers, submission comments and rubric assessment, module items and content details). With scopes enforced and this off, Canvas refuses those reads. |
| State, after saving | **ON** |

The administrator then gives you two values:
1. The **Client ID**, a long number shown in the key's "Details" column. It is **not** a secret.
2. The **Key**, shown with "Show Key". It **is** a secret. It goes only into Part C, never into chat, email to Claude, a file or Git.

Also confirm your school's Canvas address. NORTHSTAR 4.4 used `https://nnps.instructure.com`; check that it is still yours.

## C. Store the secret Key in GitHub (iPad Safari)

**What.** The developer key's secret Key becomes a secret of the GitHub environment that deploys NORTHSTAR.

**Why.** The deployment copies it into the Worker's encrypted secret store through standard input. It is never shown in logs and never reaches the browser.

**Where.** On GitHub:
1. Go to **github.com › s0ndvyr/NORTHSTAR-5.0 › Settings › Environments › northstar-505**.
2. Under **Environment secrets**, choose **Add environment secret**.
3. Set **Name** to `NORTHSTAR_CANVAS_CLIENT_SECRET`.
4. Set **Value** to the Key from Part B, pasted directly into this field.
5. Save.

**Safe now?** Yes, once you have the Key. At Stage A the workflow never reads it.

Nothing else needs to change: no Cloudflare token change, no new permission, and no other secret. The server secret and your sign-in passphrase already exist.

## D. Switch the configuration to Stage D (after Part A only)

Tell Claude these **four non-secret values**:

| Value | Example |
|---|---|
| Canvas address | `https://nnps.instructure.com` |
| Client ID | `170000000000123` |
| NSX-027 reference | `NSX-027 2026-12-15 district LMS admin email` |
| Resources | "all 12" (recommended), or a subset your district approved |

Also state explicitly that you authorize Stage D.

Claude then changes `apps/worker/wrangler.jsonc` on the branch:
- `NORTHSTAR_BFF_MODE` to `canvas`;
- the address, Client ID and reference into their fields.

The deployment guard checks the result and refuses anything malformed:
- a non-https address, or one with a path or a trailing slash;
- a Client ID that is not a number (for example the secret pasted by mistake);
- a reference without `NSX-027`;
- an unknown or write resource;
- any AI switch;
- any other Worker, route or domain.

## E. Deploy, connect and verify (iPad)

**1. Approve the deployment.** The push in Part D starts "NORTHSTAR 505 — Qualify and deploy". When it waits, go to **GitHub › Actions › the run › Review deployments › northstar-505 › Approve and deploy**. Approve only a run whose qualification passed.

If the run stops with **Owner action required: Stage D needs the Canvas developer key's secret**, do Part C, then **Re-run all jobs**. Nothing was deployed.

**2. Connect.** On the iPad:
1. Open `https://northstar-505.s0ndvyr.workers.dev`.
2. Sign in with your NORTHSTAR passphrase.
3. Open **Settings › Canvas** (`/integrations/canvas`) and choose **Connect Canvas**.
4. Canvas opens: sign in to Canvas there if asked, then choose **Authorize**.
5. You return to NORTHSTAR, and the first read-only sync starts.

**3. Verify with your real data** (this is the "real Canvas verified" status; tell Claude each result):

| Check | Expected |
|---|---|
| Canvas page | "Connected · \<your Canvas host\>", signed in as you, last sync time, every scope succeeded or a clear reason |
| Courses | Your real current courses, each once; concluded ones are not in the default list |
| Assignments | Real due dates; Submitted/Graded only where Canvas says so; "Open in Canvas" opens the right page |
| Calendar | Real Canvas events next to your personal ones, with no duplicates |
| Gradebook | Real posted grades, marked CANVAS with "Current"; no grade where Canvas shows none |
| Resources | Modules, pages and files of a course |
| Freshness | After 30 minutes with NORTHSTAR open, the Canvas page lists an "automatic" sync |
| Disconnect, then connect again | "Canvas confirmed that NORTHSTAR's access was revoked."; your notes and plans are kept |

The iPad's Safari and a Home Screen copy of NORTHSTAR keep separate sign-ins, so each one connects to Canvas once.

**4. If something fails.** Note the message on the Canvas page; it never shows tokens. The most likely institutional causes:

| Symptom | Likely cause |
|---|---|
| "Authorization did not complete" right after Canvas | The redirect URI in the key does not match exactly. |
| Some scopes "permission denied" | Enforce Scopes is missing one of the 12 scopes, or Allow Include Parameters is off. |
| "Authorization was declined" | Authorize was not chosen, or the key is not ON. |

## What Claude will never do

- Ask for or accept the secret Key, your Canvas password or any token in the conversation.
- Use a personal access token instead of the district's developer key.
- Switch to Stage D before the NSX-027 authorization is recorded.
- Approve a deployment.
- Add any write operation: submissions, grades, quizzes, discussions or announcements.
- Call Canvas data "real" before you have verified it in Part E.
