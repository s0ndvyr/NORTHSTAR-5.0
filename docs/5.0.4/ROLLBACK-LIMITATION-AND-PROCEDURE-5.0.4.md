# Phase 5.0.4: Rollback Limitation and Safe Rollback Procedure

**Owner decision B (recorded 2026-12-05):** the owner accepts the documented rollback limitation for 5.0.4 (OWNER-DECISION-REGISTER-5.0.4.md, Request B, option B1). This document describes that limitation and the procedure to follow if a rollback is ever needed.

**Scope.** This covers taking a browser that has used any 5.0.4 build (5.0.4, 5.0.4.1 or 5.0.4.2) back to the formally closed **5.0.3** build:

- qualified build `3172c0fdb7b83f340a824e990a3cc88861f78ebd`;
- closure documents at `3279a7f11466cf7cd6a3471fd8a479f34306bf08`.

The narrower rollback from 5.0.4.2 to 5.0.4.1 is covered in §8. No rollback is planned, and none was performed against the owner's data.

## 1. The risk

When a browser goes back to 5.0.3 while **5.0.4 Canvas event-adjustment records** exist in it, two 5.0.3 functions break:

| 5.0.3 function | What happens | Evidence |
|---|---|---|
| Canvas page › **Verify data integrity** | It stops with an internal error (`TypeError`) in the click handler. **No result message appears.** Nothing is changed. | `evidence/old-build-compat-result-5.0.4.txt`: "Verify data integrity (5.0.3): THROWS TypeError…" |
| Canvas page › **Restore from export**, with an export that contains event adjustments | The whole file is refused: "The export contains an invalid entry." Nothing is restored and nothing is changed. This applies to a 5.0.4 export, and equally to an export made by 5.0.3 itself while adjustments exist. | Same file: "restore preview of a 5.0.4 personal export (5.0.3): {"ok":false,…}". The code check is quoted in §6. |

**The records themselves are kept. This is not data deletion.** The 5.0.3 build keeps:

- every adjustment record;
- adjustments through its own Canvas refreshes;
- adjustments in its own personal export.

5.0.3 does not show the adjustments; it shows Canvas's own values for those events. The academic data written by 5.0.4 (event `location` and `reminderMinutes`) is also kept by 5.0.3's own saves and edits, though 5.0.3 does not show those fields. 5.0.3 ignores the Dashboard Studio store and leaves it in place. All of this is in `evidence/old-build-compat-result-5.0.4.txt`.

**Why it happens.** 5.0.3's validator (`apps/web/src/domain/provider-store.ts` at `3279a7f`) has no entry for the overlay type `calendar-event`, which 5.0.4 added. Its integrity check calls that validator for every overlay and fails on the missing entry. Its restore accepts only the overlay types it knows. 5.0.3 is formally closed and frozen, so this cannot be fixed in 5.0.3. Fixing it would need a 5.0.3.1, which means reopening a closed phase. The owner did not choose that option (B2).

**The evidence still applies to 5.0.4.2.** The compatibility check was run with the 5.0.4 code (commit `3936ad8`, 2026-12-04) against the 5.0.3 code (`3279a7f`). Between `3936ad8` and the qualified 5.0.4.2 build `96d946b`, the only change outside the dashboard is a 12-line change to the shared sheet component (`src/workspaces/shared.tsx`). The provider store, the provider lifecycle (export, restore, integrity), the calendar workspace, the academic store and the server are unchanged. You can confirm this with:

```
git diff --stat 3936ad8 96d946b -- apps/web/src apps/web/server ':!apps/web/src/workspaces/dashboard' ':!apps/web/src/domain/dashboard-*' ':!apps/web/src/dashboard-504.css'
```

It lists only `shared.tsx`.

**When the limitation applies.**

- **Where adjustment records come from.** One is created the first time a Canvas event is adjusted in 5.0.4.x, using Calendar › Adjust with a provider connected.
- **Clearing does not remove one.** **Use Canvas values** keeps the record, with empty fields (engineering decision E4), and the 5.0.3 failure also happens for a cleared record.
- **What does remove them.** The records stay until **Delete my plans for Canvas items** is used in that browser.
- **Where they are stored.** They live only in that browser's storage for that site address: IndexedDB `northstar-5-provider-v1`.
- **The owner's case so far.** Real Canvas cannot be connected until NSX-027, so any adjustment records in the owner's browsers would come from the **simulated provider** (for example iPad check 18). Claude cannot see the owner's browsers and does not know whether such records exist.

## 2. Step 1: find out whether adjustment records exist (in 5.0.4.2, before any rollback)

Do this in **every** browser and device that used 5.0.4.x and will use the rolled-back build.

1. Open **Settings › Canvas connection › View Canvas status**, which is the Canvas page.
2. Look for the **Data on this device** panel:
   - **No such panel:** this browser has no Canvas records and no personal plans for Canvas items. It has **no adjustment records**, so the limitation does not apply there.
   - **The panel is shown but has no "Delete my plans for Canvas items" button:** this browser has **no personal plans of any kind** for Canvas items, so it has no adjustment records.
   - **The button is shown:** personal plans exist. They may be assignment plans, notes or event adjustments. Go to step 3.
3. Tap **Export my plans and notes**. Open the downloaded `northstar-canvas-personal-data-….json` in a text viewer and search for `"entityType": "calendar-event"`.
   - **Found:** event-adjustment records exist, including any cleared ones. The limitation applies.
   - **Not found:** the personal plans are of other kinds, and the limitation does not apply.

   The export lists every personal overlay, cleared adjustments included, by its Canvas identity (`createProviderPersonalExport`, `apps/web/src/domain/provider-lifecycle.ts`). It is written with two-space indentation, so the text appears exactly as shown above.

A Calendar badge is not a reliable check. Calendar marks only *active* adjustments ("your adjustment"); a cleared adjustment shows nothing there but still counts.

If the Canvas page says its stored data is **unreadable**, stop and use §7.

## 3. Step 2: preserve data before rollback (required)

Do all of this in 5.0.4.2, in each affected browser, **before** switching builds. Save the files outside the browser, for example in the Files app or iCloud Drive, because clearing website data removes everything stored in the browser.

| Export | Where | Contains |
|---|---|---|
| Canvas personal data | Canvas page › Data on this device › **Export my plans and notes** | Personal plans, notes and event adjustments for Canvas items. No Canvas content, grades or credentials |
| Academic workspace backup | Settings › **Export backup** | Courses, assignments, events (with `location` and `reminderMinutes`), grade records, resources and study items |
| Dashboard layouts | Dashboard › **Layouts › Export and import › Export all layouts** | Saved layouts and card settings, including your notes and lists. **Unsaved layout changes are not exported:** Save or Discard them first (§8) |

Also record the exact 5.0.4.2 build: top bar `PREVIEW · 5.0.4.2 · 7e9093e`, handoff commit `7e9093e4af8978ed959d15a9753b8862b8497d87`. **Keep the branch and the handoff bundle.** They are the way back.

## 4. Step 3: what 5.0.3 can and cannot do with 5.0.4 data

| With 5.0.4 data present | 5.0.3 |
|---|---|
| Load, show, edit and save the academic workspace | Works. The 5.0.4 event fields are kept but not shown (verified) |
| Show Canvas events | Shows **Canvas's** values. Your adjustments are not shown, but they are kept (verified) |
| Canvas refresh | Works, and keeps the adjustments (verified) |
| Its own Canvas personal export | Works, and includes the adjustments (verified) |
| **Verify data integrity** | **Does not work** while any adjustment record exists. The missing message is the failure, **not** a pass |
| **Restore from export** of a file that contains adjustments | **Refused as a whole.** This also applies to its own export made while adjustments exist |
| Restore of a 5.0.4 academic backup (Settings) | **Not tested.** No claim is made |
| Dashboard | 5.0.3's fixed dashboard. The Dashboard Studio store is ignored and kept (new keys that 5.0.3 never reads or writes) |

**5.0.3 cannot verify or restore data that contains 5.0.4 adjustments.** Do not rely on 5.0.3 for either while such records exist, and do not edit export files by hand to get past the refusal. Every export carries a checksum, and an edited file is refused ("checksum mismatch").

## 5. Step 4: decide, knowing the consequences

**Option 1: roll back with the adjustment records kept.** This is the usual choice.

- You lose 5.0.3's integrity check and its restore of any personal export containing adjustments, for as long as you stay on 5.0.3.
- Calendar shows Canvas's values instead of your adjustments.
- 5.0.4's dashboard, event locations and reminders are not shown.
- Nothing is deleted, and returning to 5.0.4.2 is §7.

**Option 2: delete the personal plans before rolling back.** Use this only if 5.0.3's integrity check or restore is really needed. Do it in 5.0.4.2, after the §3 exports.

- Canvas page › **Delete my plans for Canvas items** deletes **all** personal plans and notes for Canvas items on this device, not only event adjustments. The confirmation says "This cannot be undone". There is no control that removes only the adjustments.
- Afterwards there is no `calendar-event` overlay left, so the 5.0.3 failure has nothing to trip on. This follows from the code in §6. **It was not run as a separate test against 5.0.3.**
- **On 5.0.3 the deleted plans cannot be brought back.** The only copy is the §3 export, and 5.0.3 refuses it because it contains adjustments. They can be restored only after returning to 5.0.4.2 (§7), and only for items whose Canvas records are present.

**Claude's recommendation is Option 1.** Option 2 trades personal data for a verification function, and that trade is the owner's call.

## 6. Code basis

These are read from the code, not assumed:

- **Integrity check fails (5.0.3).** `verifyProviderIntegrity` calls `validateOverlayPatch(overlay.entityType, …)` for every overlay. 5.0.3's field table has no `"calendar-event"` entry, so the call fails with "Cannot read properties of undefined (reading 'includes')", as recorded in the evidence.
- **Restore refuses the file (5.0.3).** `previewProviderPersonalRestore` returns "The export contains an invalid entry." for any overlay type outside its list. 5.0.3's list has no `calendar-event`; 5.0.4.x's does (`apps/web/src/domain/provider-lifecycle.ts`).
- **The export includes everything (5.0.4.2).** `createProviderPersonalExport` exports every overlay, by its record or by the Canvas identity the overlay carries. Every overlay saved through the overlay service carries that identity (`provider-store.ts`, `externalKey`).
- **Visible signs in 5.0.4.2.** The **Data on this device** panel appears only when there is a connection, a Canvas record or a personal plan. The **Delete my plans** button appears only when there is at least one personal plan (`apps/web/src/provider/ProviderViews.tsx`).

## 7. Returning to 5.0.4.2, and what to do if something goes wrong

**Normal return.**

1. Put the 5.0.4.2 handoff back into the Codespace, using the import script with commit `7e9093e`, tree `f7b31ce`.
2. Build it and start the preview **at the same address** as before: same Codespace and same port, for example `-4173`. Browser storage belongs to one site address, so a build served at another address sees none of the data.
3. Stop any server already running before starting the new one, because the version is read when a server starts. Confirm the top bar reads `PREVIEW · 5.0.4.2 · 7e9093e` before using it; if it still shows another version, reload the page.

**What to expect after returning.**

- **Adjustments come back.** 5.0.3 kept them (verified), and 5.0.4.2 shows kept adjustments the same way it did before. A full round trip 5.0.4 → 5.0.3 → 5.0.4 was **not run as one test**; the kept records and the 5.0.4 behaviour were each checked separately.
- **Run the integrity check again.** In 5.0.4.2, Canvas page › **Verify data integrity** works with adjustments present: the unit test "adjustments are in the personal export, restore through the overlay service, and pass the integrity check" checks this.

**If browser data was lost, for example because website data was cleared.** Restore in **5.0.4.2** from the §3 files:

- **Academic workspace:** Settings › **Restore from a NORTHSTAR backup**. It asks before replacing anything.
- **Canvas personal data:** connect the provider and refresh first, then Canvas page › **Restore from export**.
  - The preview states how many items match current Canvas records; only matching items are restored, and the rest are reported as "not found".
  - A value that differs from what you have saved since goes to **Conflicts** instead of overwriting.
  - Personal plans for Canvas items that no longer exist cannot be reattached.
- **Dashboard layouts:** Layouts › **Import layouts…**. Imported files are validated.

**If something does not match: escalation.**

1. Stop. Do **not** use **Delete my plans for Canvas items**, **Start a new Canvas store**, **Reset demo workspace** or clear website data.
2. Keep every export file.
3. If the Canvas page reports **unreadable** stored data, use **Download stored Canvas data** first. The download is the only copy of that data. This raw-recovery path is covered by Test A (J57).
4. Report what was seen to development, with the version line, the step, any message and the export files if you choose to share them.

Any fix would be a new application version (5.0.4.3, under docs/VERSIONING-POLICY.md) and needs the owner's authorization. 5.0.3 itself stays closed.

**Not guaranteed.**

- Recovery of data that was in neither the browser nor an export.
- Reattaching plans to Canvas items that have gone.
- Anything about real Canvas: everything here was verified with the simulated provider only (NSX-027).

## 8. Narrower rollback: 5.0.4.2 to 5.0.4.1

This is risk R-504-09 (`evidence/old-build-compat-result-5.0.4.2.txt`).

- **Kept:** every saved layout. The 24-layout limit was kept for this reason.
- **Dropped:** unsaved layout changes and the starter tag, on 5.0.4.1's first save. The 5.0.4.2 text stays in the backup copy until 5.0.4.1's second save.
- **Procedure:** **Save** or **Discard** unsaved changes before rolling back.

Event adjustments are unaffected, because 5.0.4.1 understands them.
