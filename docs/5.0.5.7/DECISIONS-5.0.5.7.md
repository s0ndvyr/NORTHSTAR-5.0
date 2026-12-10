# NORTHSTAR 5.0.5.7 — owner decisions

| ID | Date | Decision | Source |
|---|---|---|---|
| D-5057-01 | 2026-12-10 | Amend OD-501-06 for 5.0.5.7: JavaScript raw 800 → 880 KiB, CSS raw 125 → 135 KiB. JavaScript gzip 250, CSS gzip 30 and total gzip 300 unchanged. | Owner answer in session, 2026-12-10 ("Raise JS 800→880, CSS 125→135"). |
| D-5057-01b | 2026-12-10 | Amend OD-501-06 again for 5.0.5.7: JavaScript gzip 250 → 262 KiB. CSS gzip 30 and total gzip 300 unchanged. Reason: D-5057-01 was approved on my statement that gzip would be unaffected; that estimate was wrong (measured 254.69 KiB after minifier tuning). | Owner answer in session, 2026-12-10 ("Raise JS gzip 250→262"). |
| D-5057-02 | 2026-12-10 | Build a separate preview Worker `northstar-preview` (own D1 database, own encryption key, never `northstar-505`), deployed only after the owner's approval in GitHub environment `northstar-preview`. | Owner answer in session, 2026-12-10 ("Build the preview Worker"). |
| D-5057-03 | 2026-12-10 | Send the requesting browser's User-Agent to the configured Canvas origin only; never to other hosts. | 5.0.5.7 assignment §5.2 (owner-approved restricted behaviour). |
| D-5057-04 | 2026-12-10 | Personal Canvas token integration continues (school office permission; NSX-027 attestation unchanged). | 5.0.5.7 assignment §5. |
| D-5057-05 | 2026-12-10 | Keep the Developer Console history in its own IndexedDB database (`northstar-5-diagnostics`), not localStorage. Only the small settings record stays in localStorage. Reason: journey J69 showed diagnostic writes competing with academic data for the localStorage quota; diagnostics must never cost the owner data. | Engineering decision within the assignment (§4.5 bounded storage, §2.2 no destructive changes to user data). No existing data is moved or changed. |
| D-5057-06 | 2026-12-10 | Data-source policy (DATA-SOURCE-INTEGRITY-5.0.5.7.md): with any provider record or a live connection, demo fixtures are left out of every view by stored provenance (never deleted, never matched by title or date). The source label is derived from the same decision plus network and per-scope coverage. A Canvas 403/404 on one area of a course that Canvas still lists counts as "not shared" (restricted), not as a failed request; the label still says PARTIAL SYNC. | Owner assignment "Canvas Data Source Integrity Investigation and Repair", stages B, D and F. No migration; no allowlist change. |

Not changed: the 12-resource GET-only allowlist, encryption, CSRF and reauthentication controls, D1 schema (no migration
in 5.0.5.7), production configuration and secrets.
