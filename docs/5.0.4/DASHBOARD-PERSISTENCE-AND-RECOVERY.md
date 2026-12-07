# Phase 5.0.4 — Persistence, Recovery and Rollback

Covers the new Dashboard Studio store and the 5.0.4 additions to existing stores. Persistence inventory: `docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` §14 (checked by `npm run check:architecture`: every persistent name and storage call site is listed).

## 1. Stores

| Store | New / changed | Content |
|---|---|---|
| localStorage `northstar-5-dashboard-v1` | **New** | The dashboard: layouts (widget instances and settings, including your own note, checklist and list text), active mode and layouts, display preferences, restore points |
| localStorage `northstar-5-dashboard-backup-v1` | **New** | The previous good copy, rotated before every write |
| localStorage `northstar-5-dashboard-unreadable-v1` | **New** | Stored dashboard text this build could not read, kept aside once; deleted only when you confirm "Discard permanently" |
| localStorage `northstar-5-academic-demo-v1` | Changed (additive) | Events may carry optional `location` (≤ 200 characters) and `reminderMinutes` (integer 0–10080) |
| IndexedDB `northstar-5-provider-v1` | Changed (additive) | Overlays may now annotate `calendar-event` records (personal adjustment fields) |

The dashboard store is **separate from the academic workspace** (layout data is not academic data). "Reset demo workspace" does not reset the dashboard; each layout has its own Reset.

## 2. Autosave and its status

- A change is saved 350 ms after the last edit, and at once when the page is hidden (pagehide / tab switch).
- Every write: (1) refuses to overwrite a **newer revision saved by another tab** and adopts that one instead, with a notice ("Updated from another tab"; NC-504-6); (2) copies the current text to the backup key; (3) writes; (4) **reads back and compares**. If anything fails, the previous text is put back and the status says **Not saved** with the reason and **Try again**. The status never says "Saved" for a write that did not land (unit test "never reports success for a failed write").
- Status values shown in the edit bar: **Saved**, **Saving…**, **Starting layout · saved on your first change** (a browser that has never saved a dashboard: nothing is written until you change something, J78), **Not saved: …**.
- Size limit: 1,500,000 characters; a larger dashboard is refused with "Not saved: the dashboard is too large".

## 3. Recovery

| Situation | What happens |
|---|---|
| Saved copy unreadable (damaged JSON, wrong format) | The unreadable text is kept aside (`…-unreadable-v1`), the backup copy is loaded if readable, otherwise the starting layouts; a notice says what happened. Customize › Layouts › **Unreadable saved data** offers **Download it** (a `.txt` file) and **Discard…** (confirmation). J84 |
| Readable copy with problems (unknown widget, unsupported size, duplicate ids, a mode without a layout, bad active layout) | Repaired item by item; unknown widgets are **kept** (shown as unavailable, settings preserved, bounded to 4,000 characters); each repair is listed in a notice |
| Browser storage unavailable (private mode, blocked) | The dashboard works for the session from the starting layouts; the status says "Not saved: browser storage is unavailable" |
| Another tab changed the dashboard | The newer store is adopted (storage event and the revision check) |
| A layout was deleted, reset or replaced by a restore | A restore point was kept first; **Restore** brings it back (Customize › Layouts) |
| An edit was a mistake | Undo / Redo (50 steps per tab) |

## 4. History

Restore points (up to 10 per layout, 80 in total; oldest dropped first) are created by **Save layout** (manual) and automatically before reset, delete, restore and import. Each shows its name, reason and time.

## 5. Migration statement

**No persisted-data migration is performed in 5.0.4.**

- The dashboard store is new: no existing data is converted; a browser without it starts from the three starting layouts.
- `location` and `reminderMinutes` are optional fields on the existing event record; the schema version is unchanged (1 / 2); absent fields are valid. The 5.0.3 validator tolerates them (verified: evidence/old-build-compat-result-5.0.4.txt).
- Calendar-event overlays use the existing overlay record shape in the existing provider store (no new database, object store or index).

Backup: the existing Settings › Export backup (academic workspace) and the Canvas page's personal-data export already include the new event fields and the event adjustments; the dashboard has its own layout export (Customize › Layouts › Export all layouts).

## 6. Rollback to the closed 5.0.3 build

Verified with the 5.0.3 code against 5.0.4 data (evidence/old-build-compat-result-5.0.4.txt):

| Data | On 5.0.3 | Lost? |
|---|---|---|
| Dashboard Studio store | Ignored (5.0.3 shows its own fixed dashboard) | No — still there when 5.0.4 is used again |
| Event `location`, `reminderMinutes` | Not shown; kept by 5.0.3's own saves and edits | No |
| Canvas event adjustments | Not shown (Canvas's values appear); kept through 5.0.3 refreshes; included in 5.0.3's personal export | No |
| 5.0.3 "Verify data integrity" (Canvas page) | **Does not work** while any adjustment record exists (throws; no message) | — |
| Restoring a 5.0.4 personal export that contains adjustments, in 5.0.3 | **Refused as a whole** ("The export contains an invalid entry.") | Nothing changed |

Procedure if a rollback is ever needed: (1) in 5.0.4, export the dashboard layouts, the JSON backup and the Canvas personal-data export; (2) install the 5.0.3 build; (3) do not rely on 5.0.3's "Verify data integrity" or on restoring the 5.0.4 personal export there; (4) returning to 5.0.4 shows everything again. This limitation was **accepted by owner decision B (2026-12-05)** (OWNER-DECISION-REGISTER-5.0.4.md §0; risk R-504-03). The full, safe procedure — identifying adjustment records, preserving data, consequences, returning to 5.0.4.2 and escalation — is **[ROLLBACK-LIMITATION-AND-PROCEDURE-5.0.4.md](ROLLBACK-LIMITATION-AND-PROCEDURE-5.0.4.md)**; follow that document rather than the short list above.

## 7. Privacy

All of this is stored in plaintext on the device (unchanged R-503-14, security review deferred to 5.0.6). Layout exports contain only layouts and your widget text; they never contain academic records, Canvas data or credentials.

## 8. 5.0.4.2 additions (layout management)

- **Same store, same schema version (1).** Each layout may now carry `preset` (the starter it came from) and `draft` (its unsaved changes: columns, cards, updatedAt). Restore points gain two reasons: `before-save` (the previous saved version, kept by Save) and `unsaved-changes` (kept by Discard and by Reset to Default when it discards). No persistent key was added; no migration; a 5.0.4.1 store is read unchanged.
- **Unsaved changes are autosaved** with the rest of the store (same revision check against other tabs, same backup copy). They survive reloads and closing the tab until Save, Save as new or Discard.
- **Validation:** unsaved changes are untrusted input like everything else: each card is validated; an unreadable draft is left out with a message and the saved layout is used; a draft equal to the saved layout is dropped. Exports never contain unsaved changes and imports ignore them.
- **Limits unchanged:** 24 layouts (kept on purpose for rollback safety), 40 cards per layout, 10 restore points per layout.
- **Rollback to 5.0.4.1:** no saved layout is lost; unsaved changes and the starter tag are dropped on 5.0.4.1's first save (the 5.0.4.2 text stays in the backup copy until its second save). Save or Discard before rolling back. Evidence: `evidence/old-build-compat-result-5.0.4.2.txt`; details: LAYOUT-MANAGEMENT-5.0.4.2.md §9. Rolling back further, to 5.0.3, is unchanged (§6).
