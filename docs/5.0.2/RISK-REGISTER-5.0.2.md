# Phase 5.0.2 — Risk Register

Classification:
- **Open** — needs action before the item's target.
- **Gated** — waits for an owner or external authorization.
- **Accepted** — residual risk, with reasoning.
- **Closed** — resolved in 5.0.2.

| ID | Risk | Likelihood · impact | Mitigation in 5.0.2 | Status · target |
|---|---|---|---|---|
| R-502-01 | The saved-data upgrade corrupts or loses a student's workspace | Low · High | Archive-first; read-back verification; restore on failure; byte-identical reversibility check; exact original kept until the user removes it; rollback in Settings; T-M5..T-M15 and negative controls NC-1..NC-7 | **Gated** by D-502-01. No real data has been upgraded |
| R-502-02 | Upgrade runs without authorization | Low · High | Gate closed by default. No runtime switch. Two independent gate checks (NC-6/NC-7). The qualification build shows a permanent banner | Closed by design. The guard rule forbids the test override in application code |
| R-502-03 | A 5.0.1 tab or build overwrites v2 data | Low · Medium | 5.0.1 treats v2 as "saved by a different version": it preserves the data and offers recovery (T-M4). Same-build tabs preserve competing saves as conflicts (T-M10) | Accepted. The owner uses one build at a time |
| R-502-04 | Personal Completed misread as "submitted" | Medium · Medium | Separate badges and wording; "Not confirmed as submitted" note; no merged counts; AI facts separate; architecture guard against raw reads | Closed |
| R-502-05 | Cross-store restore leaves a partial state | Low · Medium | Inspection before writes; journal; add-only batch; cleanup on failure; start-up classification; confirmation before removing copied files (J63) | Accepted residual (D-502-04): not atomic, but every partial state is detected and repairable |
| R-502-06 | Archive restore fails on a full iPad | Medium · Low | Space estimate before writing; storage-full explained; nothing changed | Open for **measurement**: physical-iPad quota and eviction is D-6 (5.0.6) |
| R-502-07 | Archives and backups hold personal data unencrypted | Medium · Medium | The UI says to keep them private; nothing is uploaded | Accepted for 5.0.2, like the approved 5.0.0 JSON backup. To be reviewed with the 5.0.6 security review (R-501-07) |
| R-502-08 | Rollback to a 5.0.1 build after Completed was used on Canvas assignments shows an unlabeled status | Low · Low | The overlay value is kept; nothing is lost; the old build only lacks the label | Accepted |
| R-502-09 | Route-transition input loss (R-501-05), in-memory BFF sessions (R-501-06), plaintext provider data (R-501-07) | as 5.0.1 | Unchanged | Carried, 5.0.6 |
| R-502-10 | An order-only JSON difference treated as a change, preserving a false conflict (found during 5.0.2 development, never released) | — | Order-independent equality; regression tests; negative control NC-8b | Closed |
| R-502-11 | Settings JSON backup export failed while Canvas was connected (pre-existing 5.0.1 defect D-502-D1) | — | Settings receives the local workspace; regression journey J64 fails on the old code (NC-9) | Closed |
| R-502-12 | Bundle growth | Low · Low | Budgets enforced: JS 699.96/800 raw, 209.96/250 gzip; CSS 98.31/125; combined 228.28/300 KiB | Closed, monitored |
| R-502-13 | Browser journeys sharing the simulated fixture's global scenario interfere when run in parallel (qualification of ed8f7c3) | — | Those journeys run in one project with one worker | Closed |
| R-502-14 | R-501-05 route-transition input loss observed once in testing (qualification of b15f891) | Low · Low (unsaved typing only) | Unchanged product risk; the journey types after the page settles | Carried as R-501-05, 5.0.6 |

Real Canvas verification (V-501-01..05) remains gated by NSX-027, unchanged.
