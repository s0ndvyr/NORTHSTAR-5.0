# NORTHSTAR 5.0 — When Saved Data Cannot Be Loaded

**Requirement:** NS-DATA-005 · **Task:** NSX-022 (WC-09) · **Implemented:** `148ae8d` (logic), `4f1ca3c` (banner) · **Browser journey:** written, not yet run

## What you will see

If NORTHSTAR finds saved academic data in this browser but cannot load it, an alert titled **"Your saved academic data could not be loaded"** appears at the top of the app. It says why (the text is damaged or cut off, it was saved by a different version of NORTHSTAR, or its structure is not what this version expects) and states that NORTHSTAR has **not changed or deleted** the data.

The workspace you see is a **temporary demo workspace**. Changes you make there are not saved, and attaching files is disabled, so nothing can overwrite your original.

## What each button does

| Button | Effect |
|---|---|
| Download original data | Saves the exact stored text as `northstar-original-saved-data-<time>.json`. Nothing changes in the browser |
| Try loading again | Re-reads the saved data. If it loads (for example after the app was updated), your workspace opens normally. If not, nothing changes |
| Start a fresh workspace | After a confirmation, copies the original into this browser's recovery store (`northstar-5-academic-recovery-v1`) and then creates a fresh demo workspace. If the copy cannot be made (for example the browser's storage is full), nothing is replaced until you have downloaded the original |

## Guarantees

- The original stored text is never modified or deleted by loading, by editing the temporary workspace, by Settings reset, or by restoring a backup. A reset or restore that would replace unreadable data first archives it, and is refused if the archive cannot be written.
- Archived copies stay until you remove them; NORTHSTAR never removes them automatically.
- Attachment files (stored separately in the browser) are not touched.

## What this does not do

It does not repair or partially import damaged data, and it does not read the recovery store back into the workspace yet. To get data out of a recovery copy, use the downloaded original and a developer or a future import tool. A visible list of archived copies in Settings is not built.

## Evidence

Domain behavior: 18 tests in `academic-recovery.test.ts` (damaged, truncated, wrong-structure and future-version data, quota, blocked storage, interrupted writes, restart recovery, corrupted conflict and recovery stores), run through a local test shim; mutation checks confirmed the tests fail when each safeguard is removed. The banner rendered correctly for all three reasons under react-dom/server. The Playwright journey "tells the student when saved data cannot be loaded and never replaces it silently" exists but **has not been run**. Real Vitest, the full typecheck and the production build have not run locally.
