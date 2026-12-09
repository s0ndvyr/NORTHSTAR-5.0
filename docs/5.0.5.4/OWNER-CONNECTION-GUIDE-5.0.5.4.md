# NORTHSTAR 5.0.5.4: connecting Canvas with your personal access token (owner guide)

This replaces the developer-key route of CANVAS-CONNECTION-OWNER-GUIDE-5.0.5.3.md **for personal-token mode**. The developer-key route still works if it is ever wanted.

**Never paste your Canvas token into Claude, ChatGPT, GitHub, an email, a note or a source file.**
- The only place it goes is the token field on NORTHSTAR's Canvas page, on your own device.
- Claude will never ask for it.

| Step | What | Who | Status |
|---|---|---|---|
| A | Record the NSX-027 reference and authorize Stage D personal-token | You, in a message to Claude | **Done 2026-12-09** (STAGE-D-5.0.5.4.md §1–§2) |
| B | Approve migration 0003 and the deployment | You, in GitHub | Open |
| C | Create the token in Canvas and save it in NORTHSTAR | You, on the iPad | Open; needs your separate connection approval |
| D | Verify with your real data | You, then tell Claude the results | Open |

## A. NSX-027 reference and Stage D authorization

NORTHSTAR's Canvas gate (NSX-027) stays closed until a reference to the institutional permission is recorded. You told Claude the school office confirmed that personal-token use is permitted. If you consider that the NSX-027 authorization, send Claude:

1. **A short reference** containing `NSX-027`, for example:
   `NSX-027 2026-12-08 school office confirmation, personal token`
   - Use letters, digits, spaces and `. _ : # / -` only, 3–120 characters.
   - Do not include names, phone numbers or email text.
2. **Your Canvas address**, for example `https://yourschool.instructure.com` (https, no path).
3. **The resources**: "all 12" (recommended), or a subset.
4. **An explicit sentence**, for example: "I authorize Stage D with personal-token authentication for northstar-505."

Claude then changes `apps/worker/wrangler.jsonc` on the branch:
- `NORTHSTAR_BFF_MODE` to `canvas`;
- `NORTHSTAR_CANVAS_AUTH` to `personal-token`;
- the address, reference and resources into their fields;
- client id left empty.

The deployment guard refuses anything malformed.

## B. GitHub: migration approval and deployment (iPad Safari)

1. **Approve the database change once.**
   - Go to GitHub › repository › Settings › Environments › **northstar-505** › Environment variables › **Add environment variable**.
   - Name: `NORTHSTAR_D1_MIGRATION_APPROVAL`. Value: `0003_canvas_credentials`.
   - This allows one new, empty table (`canvas_credentials`). Nothing existing is changed (DEPLOYMENT-5.0.5.4.md §3).
2. **Approve the deployment.**
   - Go to GitHub › Actions › "NORTHSTAR 505 — Qualify and deploy" › the run › **Review deployments** › northstar-505 › **Approve and deploy**.
   - Approve only a run whose qualification passed.
   - If the run stopped at "Check the deployed database" before you set the variable, use **Re-run all jobs**.
3. The run creates the encryption key itself. You never see or handle it.

## C. Create the token and save it in NORTHSTAR (needs your connection approval)

The directive requires a separate owner approval before NORTHSTAR connects to your real Canvas account. Doing this step yourself, after telling Claude you approve the connection, is that approval.

1. **In Canvas** (Safari): **Account › Settings › Approved Integrations › New Access Token**.
   - Canvas labels can differ slightly by version.
   - **Purpose:** `NORTHSTAR`.
   - **Expires:** set a date, for example the end of the term.
   - Generate it and copy the token. Canvas shows it only once.
2. **In NORTHSTAR:**
   - Open `https://northstar-505.s0ndvyr.workers.dev`, sign in with your passphrase, and open **Settings › Canvas**.
   - If you signed in more than 15 minutes ago, NORTHSTAR asks you to sign in again first.
   - **Canvas address:** your school's address.
   - **Personal access token:** paste the token.
   - Choose **Check and save token**.
3. NORTHSTAR checks the token with Canvas, and only if Canvas accepts it, saves it encrypted on the server. The page then says "Checked with \<your name\> and saved encrypted on this server. Synchronizing." The field empties.
4. If Safari offers to save a password, choose **Not Now**.
5. Clear the clipboard: copy any other text.

## D. Verify (this is "Real Canvas verified")

Use the verification table of CANVAS-CONNECTION-OWNER-GUIDE-5.0.5.3.md Part E.3:
- courses;
- assignments;
- calendar;
- gradebook;
- resources;
- freshness after 30 minutes.

Also check the physical iPad list in IPAD-PWA-TESTING-5.0.5.4.md §3. Tell Claude the results, never the token.

**Disconnect, then connect again.**
- The page explains that NORTHSTAR deleted its copy.
- **Also delete the token in Canvas** (Approved Integrations › the NORTHSTAR token › delete). NORTHSTAR does not delete it there (KNOWN-LIMITATIONS L-3).
- Your notes and plans are kept.

## Messages you may see

| Message | Meaning |
|---|---|
| "Canvas did not accept this token. It may be mistyped, expired or deleted." | Nothing was saved. Create a new token |
| "This server is set up for \<host\> only. Your token was not sent anywhere." | The address does not match the configured school |
| "Your token stopped working" | Canvas refused it (expired or deleted). NORTHSTAR erased its copy. Save a new one |
| "Your saved token cannot be used" | The server cannot decrypt it (for example after a key change). Save it again |
| "Too many attempts" | Wait and try later (at most 10 saves per hour) |

## What Claude will never do

- Ask for, accept or handle your token, your Canvas password or the encryption key.
- Record the NSX-027 reference or switch to Stage D without your words.
- Approve a deployment or set the migration approval.
- Add write operations (submissions, grades, quizzes, discussions, announcements).
- Call Canvas data "real" before you have verified it in Part D.
