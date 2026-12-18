# NORTHSTAR milestone 5.0.6.4.1 — Functionality, Navigation and Quality of Life

Application **5.0.6.5** (D-5065-02; 5.0.6.4 is delivered and frozen). Branch `development/5.0.6.4.1-functionality-qol`
from `07e1f74`. Budgets: D-5065-01. Production (`northstar-505`, 5.0.5.6) untouched; preview only through the
`northstar-preview` workflow and its owner approval.

## 1. Owner sign-in: root cause and repair

**What the deploy logs show** (no secret value was read; GitHub secret metadata is not readable from this environment):

| Run (UTC, Dec 18) | Commit | Passphrase step | Long-lived secrets |
|---|---|---|---|
| 50141785253, 00:00 | `988f049` (5.0.6.3) | Found `NORTHSTAR_OWNER_PASSPHRASE` in environment `northstar-preview`, hashed it, installed `NORTHSTAR_OWNER_PASSPHRASE_HASH` | **Replaced** `NORTHSTAR_BFF_SECRET` and `NORTHSTAR_CREDENTIAL_KEY_G1` after an empty `wrangler secret list` |
| 50184082029, 00:08 | `07e1f74` (5.0.6.4) | Same; hash installed at 00:08:11 | Kept |

The preview workflow uses environment **northstar-preview**, reads the intended secret and installs only its hash on the
**northstar-preview** Worker, whose database is the separate `northstar-preview` D1 database. The app talks only to its
own origin. Production has its own environment and Worker and was not deployed.

**Root causes**

1. *A GitHub secret change is not a deployment.* The Worker holds the hash installed by the last preview deployment. A
   passphrase changed in GitHub after 00:08 UTC is unknown to the preview until the workflow runs again, and nothing
   showed when the hash had been installed, so "incorrect passphrase" was indistinguishable from a typo.
2. *Exact-text comparison.* The hash was made from the secret's exact text and the sign-in compared exact text. A value
   pasted into GitHub with a trailing newline or space (common when copying) can never be matched by what is typed.
3. *Unsafe secret creation (found during the investigation).* Run 50141785253's secret listing came back empty without
   an error; the step treated both secrets as missing and created new random values. Effects: every preview session
   was signed out, and a Canvas token saved before 00:00 UTC Dec 18 is encrypted with a key that no longer exists
   (the Connection screen reports it as unreadable; it must be entered again once). The old key was random and never
   stored anywhere else; academic data and the browser cache are unaffected.

**Repair**

- One normalization, Unicode NFC and no surrounding whitespace, in the hash tool (`scripts/hash-passphrase.mjs`) and in
  the Worker (`normalizePassphrase`, `verifyPassphrase`). Hashes installed before this still verify (the exact text is
  also accepted, only when it differs from its normalized form, so the normal case costs one derivation). The hash tool
  notes, without the value, when whitespace was removed.
- The workflow writes `NORTHSTAR_OWNER_PASSPHRASE_SET_AT` (an ISO time, not secret) next to the hash; the Worker reports
  it in `GET /owner/session` (`passphraseSetAt`); a wrong passphrase now says "This server received its passphrase from
  GitHub on …; a passphrase changed in GitHub after that works only after the deployment runs again."
- Live check **A-4h** (after every preview deployment): the Worker reports exactly the install time this deployment
  wrote, so the rotated secret is proven to have reached the intended Worker.
- The secret step retries an empty listing four times and, for an existing preview database, **stops the deployment**
  instead of replacing secrets.

**Verification**: Worker tests in the local Cloudflare runtime (`test/owner-passphrase.test.ts`): secret with a trailing
newline, a stray space typed, a hash from before the repair, Unicode NFC, the install marker and its validation, and
rotation (the new passphrase is accepted and the previous one refused). Transport test for the hint. Workflow guard
tests (`test/preview.test.ts`). Correct sign-in with the owner's real passphrase can only be verified by the owner on the
preview, after the next deployment.

**Production**: `.github/workflows/northstar-505-deploy.yml` has the same "create when the list does not show it" logic
for `NORTHSTAR_BFF_SECRET`, `NORTHSTAR_CANVAS_CLIENT_SECRET` and the credential key. It was not changed (production
workflow changes need owner authorization); see the report's owner decision.

## 2. Assignment navigation

NORTHSTAR shows and organizes assignments; it never edits, completes or submits them. Every Canvas assignment offers:

| Action | iPad / iPhone | Other devices |
|---|---|---|
| **Open in NORTHSTAR** (primary) | `canvas-student://<school host>/<same path>`: the Canvas Student app opens the same course and assignment. If the page is still visible after 1.8 s, a message says the app did not open and offers the browser | The official https page in a new tab |
| **Open in Browser** | The official https page (Safari) | The same |

The official address comes only from the projection: the destination resolved from Canvas fields (an external tool
through Canvas's page, a Google document named in the official instructions) or the Canvas assignment page. A Google
document opens through its own https link in both actions (iPadOS hands it to the Google app when installed). Demo and
personal assignments say that they have no official page; nothing is invented. Unsafe or foreign-host links are
refused. The title of an assignment always opens NORTHSTAR's information page; the pair appears on that page's header
and on every Assignments and course Work row. Module: `src/domain/assignment-launch.ts`; component:
`src/features/AssignmentLaunch.tsx`.

## 3. Marking period in the top bar

`PeriodIndicator` reads the same `AcademicPeriodContext` as the dashboard cards, so they cannot disagree. It shows the
current period's name and dates (icon only below 900 px, with the full details in its accessible name); its popover gives
the full dates, days left including today, progress, the next period with its countdown, and a link to edit. With no
periods it says NORTHSTAR never guesses them and links to Settings › Academic Calendar; between periods and after the
last one it says so. Dates are only those the student saved (no inference from due dates); local-date maths, inclusive
boundaries and gaps are the 5.0.6.3 rules (`marking-periods.ts`).

## 4. Card library

- **Artwork**: `WidgetArt.tsx`, one drawing per card (32), composed from a handful of shapes; colours are token classes,
  so each Theme World draws its own version. Each drawing is `role="img"` with "<card> card illustration". A unit test
  checks that every card has a drawing and that no two are identical.
- **Favorites** (star on each card) and **Recent** (cards added most recently) appear as the first library categories;
  saved in `northstar-5-card-library-v1` (inventory §19; card types only, validated, capped).
- **Preview**: any card can be shown with your live data before adding it, inside an error boundary.
- Search, categories, sizes, add/replace and every Dashboard Studio function are unchanged.

## 5. This Device card

Only what the browser exposes, read when shown, never stored or sent (`src/domain/device-info.ts`):

| Reading | Source | On iPad Safari / Home Screen |
|---|---|---|
| Battery level, charging | Battery Status API | **Not provided by Safari**: the card says "Not shared" and points to Settings › Battery › Battery Health & Charging |
| Battery health / maximum capacity | — | Not available to any web app on any platform; never shown or estimated |
| Online / offline | `navigator.onLine` | Yes |
| Home Screen app or browser tab | display-mode / `navigator.standalone` | Yes |
| Storage used by NORTHSTAR | `navigator.storage.estimate()` | Browser estimate |

No permission prompt is involved. The card is a normal Dashboard Studio card (category Custom, one per layout).

## 6. Assignments, organization and smaller fixes

- New range **Previous marking periods** (this school year's ended periods; earlier years stay under History).
- Top bar: lifted above page content so popovers are never drawn under it; items never wrap mid-label; the build badge
  truncates instead of pushing the bar wider.
- The 5.0.6.4 status vocabulary, saved views (including Missing This Marking Period and All Missing Work), freshness line
  and course health are unchanged and now sit next to the launch actions.

## 7. Tests

| Evidence | Covers |
|---|---|
| Worker `owner-passphrase.test.ts` (4) | Normalization, legacy hashes, NFC, install marker, rotation |
| Worker `preview.test.ts` (+1) | Empty-listing guard, marker command, nothing secret printed |
| `provider-transport.test.ts` (+1) | Wrong-passphrase hint with the install time; no hint when unknown |
| `assignment-launch.test.ts` (6) | Canvas deep link, external tool, quiz, Google document, paper, no link, unsafe hosts, iPad detection |
| `device-info.test.ts` (4) | iPad (no API), API reading, failures, library favorites and recents |
| `widget-art.test.ts` (2) | Every card has unique, labelled, token-only artwork |
| `coursework.test.ts` (+1 assertion) | Previous marking periods |
| J166–J169 | Top-bar period (not set up, saved, popover, dashboard agreement, portrait); library artwork, favorites, recent, preview, persistence; This Device on iPad; launch actions on simulated Canvas incl. iPad deep link and fallback |
| J79, J149 | Updated: artwork image; J149 polls the panel's style (it intermittently read a replaced node) |

Physical iPad verification (the Canvas app hand-off, the Home Screen app, VoiceOver) has **not** been performed.

### 7.1 Stability found during qualification

Two journeys intermittently waited the full 30 s (J90 in this milestone's first two qualifications; J110 once in
5.0.6.4's). J90 reproduced at 2 of 16 runs under parallel load **on the 5.0.6.4 baseline too**. Cause: a card menu closed
itself on a scroll event whenever its button had moved more than 2 px, and right after a layout switch the card is still
finishing its entrance animation, so the menu shut as it opened (slow devices can hit this). Menus now close only when
the page has actually scrolled. The academic-period clock also stopped re-rendering the whole app on every focus event
(state changes only when the minute changes; the context value is memoized). After both, J90 and J110 passed 24/24 under
the same load.

### 7.2 Qualification record

| Run | Commit | Result |
|---|---|---|
| Local `qualify.sh` | `756345d` | Failed: J100 (the sign-in hint added a period to the server message without an install time) and 20 px overflow on the Canvas page at 768 px. Fixed in `cf393c9` |
| Local `qualify.sh` | `cf393c9` | Failed: J90 and J110 timeouts (see 7.1). Fixed in `85a8e35` |
| Local `qualify.sh` (26 steps) | **`85a8e35`** | **ALL STEPS PASSED**, exit 0. Vitest 753/753; Worker 114/114; browser default 170 / 2 skipped, CSP 171 / 1 skipped, gate closed 168 / 4 skipped; Worker journeys 12/12 |

Bundle at `85a8e35`: JavaScript 971.76 / 990 KiB raw, 287.52 / 294 KiB gzip; CSS 136.18 / 140 KiB raw, 24.21 / 30 KiB gzip;
total gzip 311.73 / 320 KiB (D-5065-01).

## 8. Known limitations

- The Canvas Student app's handling of `canvas-student://` links is documented by Instructure's app behaviour, not by a
  NORTHSTAR test: it must be confirmed on the owner's iPad. Without the app, iPadOS may show its own "cannot open" alert
  before NORTHSTAR's fallback message.
- Battery level is not available in Safari; battery health is not available to web apps at all.
- A Canvas token saved before Dec 18 00:00 UTC on the preview must be entered again (see §1).
- Production's deploy workflow keeps the unsafe secret-creation logic until the owner authorizes changing it.
