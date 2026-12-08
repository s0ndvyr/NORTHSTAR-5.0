# NORTHSTAR 5.0.5.4: iPad and PWA testing report

**Deliverable 11 of 15 (WP-13).**

**Status: emulated only. No physical iPad has been tested in 5.0.5.4.** Claude has no access to an iPad, and none of the results below should be read as physical-device verification. The "iPad tested" column of the tracker stays **No** until the owner runs §3.

## 1. What was tested (Chromium, emulated)

| Check | Test | Result |
|---|---|---|
| Token form at iPad size: fields and buttons reachable without horizontal scrolling | J116 (820 × 1180 viewport, touch, mobile) | Pass |
| Touch targets at least 44 points | J116 | Pass |
| Inputs at 16 px, so Safari does not zoom on focus | J116 | Pass |
| Password field (`type=password`, `autocomplete=off`, no spellcheck or autocapitalize) | J111, J116 | Pass |
| Field cleared after submit, success and failure | J111, J112 | Pass |
| Service worker never caches `/api/` responses; no token in Cache Storage | J111 sweep; existing service-worker journey | Pass |
| A new build replaces the old cache; app opens offline | `service-worker.pw.mjs` | Pass |
| Existing iPad layout journeys (dashboard, workspaces, Canvas page) | J86 and others | Pass |

## 2. PWA-specific design points

- **One credential per account.** The iPad's Safari and a Home Screen copy keep **separate NORTHSTAR sign-ins** (separate cookie jars). The Canvas token, however, belongs to the owner account on the server. Once saved from either one, both use it after signing in. The Worker test "another browser of the same owner uses the one stored credential" covers this.
- **Reauthentication.** Saving a token needs a sign-in within the last 15 minutes. A Home Screen app that has been open for days will ask for the passphrase first. The panel signs out and shows the sign-in form, and the token must be pasted again: it is not kept while signing in.
- **Clipboard.** NORTHSTAR does not read the clipboard. The owner pastes into the field themselves.
- **Offline.** With no network, saving a token fails with "Canvas could not be reached to check the token. Nothing was saved.". Cached Canvas records remain readable offline, as before.

## 3. Physical iPad checklist (owner)

To be run after deployment and the owner's connection approval (OWNER-CONNECTION-GUIDE-5.0.5.4.md). Report each result to Claude as Pass, Fail or a description; do not include the token.

| # | Check | Expected |
|---|---|---|
| P-1 | Open the Canvas page in Safari | "Connect with a personal access token" panel; no OAuth button |
| P-2 | Tap the token field | Keyboard opens, no zoom, characters masked |
| P-3 | Paste the token and choose **Check and save token** | "Checked with \<your name\> and saved encrypted on this server. Synchronizing."; field empty |
| P-4 | Safari's password prompt, if any | Choose **Not Now** (do not let Safari keep the token) |
| P-5 | Courses, assignments, calendar, gradebook, resources | Real data (see the guide's verification table) |
| P-6 | Home Screen app: sign in | Canvas already connected; no second token needed |
| P-7 | Airplane mode, reopen | App opens; cached data shown; sync reports offline |
| P-8 | Disconnect | Explanation to also delete the token in Canvas |
