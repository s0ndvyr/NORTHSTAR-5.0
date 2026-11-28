# Phase 5.0.0 — Owner Decision Packet (one review)

**Date:** 2026-11-27 · **Register:** `PHASE-5.0.0-COMPLETION-REGISTER.md` §3 and §6 · **Status:** awaiting your answers. Nothing below is decided until you answer.

**How to answer:** reply with the item ID and **Accept**, **Reject** (with your alternative), or **Defer** for each. Example: `O-2 Accept-defer, WC-03 Accept, …`.

"Accept" takes the recommendation as written. A deferral is recorded as an explicit, approved boundary: the item leaves the 5.0.0 gate and becomes an entry criterion of the phase named.

## Summary

| ID | Question (short) | Recommendation | Blocks 5.0.0 if unanswered? | Can a deferral satisfy the gate? |
|---|---|---|---|---|
| O-2 | Authorize the v1→v2 persisted migration now? | **Defer to 5.0.2** | Yes (NS-DATA-008 stays partial) | **Yes** |
| NSX-029 | Scope of binary attachment archive/restore and cross-store transactions | **Defer archive/restore to 5.0.2; accept the current ownership protocol in place of atomicity** | Yes | **Yes** |
| WC-03 | What the editable course progress field means | **Remove the manual field from the editor; progress is always derived** | Yes (open contract defect) | No: needs an answer |
| WC-04 | Course deletion and cascade | **No deletion in 5.0.0; archive/hide in 5.0.3** | Yes (open contract defect) | **Yes** |
| WC-05 | Gradebook "graded" wording versus provider Graded | **Rename the label to "Scored" in the UI only (no data change)** | Yes (open contract defect) | No: needs an answer |
| D-2 | Accept the seven workspace integration contracts | **Accept**, with the WC-03/04/05 answers above | **Yes** | No |
| D-4 | Hosting target and security headers | **Defer to 5.0.6** | No, if deferred | **Yes** |
| D-5 | Accept the integrated cross-application architecture package | **Accept** as the 5.0.0 baseline | **Yes** | No |
| ADR-0001 | Accept the toolchain decision record | **Accept** | **Yes** | No |
| NSX-028 | Legacy 4.4 app: frozen or retired? | **Keep frozen and unchanged; decide retirement at 5.0.6** | No, if "frozen" | **Yes** |
| D-6 | Physical iPad and manual AT sessions: run now or defer? | **Run now** (about 60 minutes, checklists ready) | **Yes** | Yes, to 5.0.6, but not recommended |

No other owner-controlled item affects the 5.0.0 gate. D-1 and D-3 were resolved on 2026-11-27.

## Items

### O-2 — v1→v2 persisted-data migration
1. **Question:** Authorize wiring the tested, archive-first, reversible v1→v2 migration into the app now, or defer it?
2. **Why it matters:** it is the only path to the personal `completed` state (O-1) and the stored provider/personal status split (NS-DATA-008).
3. **Recommendation:** defer to **5.0.2 Assignment & Coursework**. The migration has no user-facing consumer until the `completed` state ships in 5.0.2, so running a stored-data migration earlier adds risk and no benefit. The v1 guards already prevent local changes to provider-owned states.
4. **If you accept:** NS-DATA-008 is recorded as "v1 guards implemented and verified in 5.0.0; schema split deferred to 5.0.2". The 5.0.2 entry criteria become: your migration authorization, plus T-M5..T-M15 green in CI.
5. **If you reject or don't answer:** if you authorize it now, I wire it into the app with tests and it goes through CI before 5.0.0 closes (roughly one more batch). Without an answer, NS-DATA-008 stays partial and blocks the gate.
6. **Blocks the gate?** Yes. 7. **Deferral satisfies it?** Yes.

### NSX-029 — attachment archive/restore and cross-store transactions
1. **Question:** Should 5.0.0 include binary attachment backup/restore and atomic metadata-plus-bytes writes, or is the current protocol enough for the foundation?
2. **Why it matters:** NS-DATA-007 and risk R-07. JSON backups exclude attachment bytes (the UI says so). Metadata and bytes live in separate stores.
3. **Recommendation:**
   - Defer binary archive/restore to **5.0.2**.
   - Accept as the 5.0.0 disposition: bytes are freed only after the saved workspace no longer owns them; orphans are found and removed only with your confirmation; files named by conflict or recovery copies are protected. True atomicity is not achievable across localStorage and IndexedDB without moving the workspace into IndexedDB, which is a persisted-data change and so falls under O-2.
4. **If you accept:** NS-DATA-007 is "verified for the ownership protocol". R-07 becomes an accepted residual risk until 5.0.2.
5. **If you reject or don't answer:** archive/restore would be specified and built in 5.0.0, which means a larger batch, and moving to IndexedDB also needs O-2.
6. **Blocks the gate?** Yes. 7. **Deferral satisfies it?** Yes.

### WC-03 — course progress field
1. **Question:** The course editor has a manual progress field, but progress is shown from assignment completion and the manual value is used only for a course with no assignments. Should the field stay?
2. **Why it matters:** an open integration-contract defect. The editor implies a value the app mostly ignores.
3. **Recommendation:** remove the manual field from the editor. Progress is always derived (0% for a course with no assignments yet). The stored value is kept untouched for compatibility, and no data changes.
4. **If you accept:** a small UI change with a regression test in 5.0.0, and the contract defect closes.
5. **If you reject:** keep the field, relabel it "Personal progress estimate", and display it only when a course has no assignments. Also small. Either answer closes it.
6. **Blocks the gate?** Yes. 7. **Deferral satisfies it?** No: a contract cannot be accepted with a known misleading field. Any answer is enough.

### WC-04 — course deletion
1. **Question:** Should a course be deletable, and what happens to its assignments, events, grades, resources and study cards?
2. **Why it matters:** an open contract item. There is no delete command today, so nothing can be orphaned.
3. **Recommendation:** no course deletion in 5.0.0. Specify archive/hide (not delete) in **5.0.3 Courses, Calendar & Resources**, with the rule that no linked record may be orphaned or silently deleted.
4. **If you accept:** the contract records "no deletion (by design) in 5.0.0", and the cascade rule becomes a 5.0.3 entry criterion.
5. **If you reject:** if you want deletion now, I need your cascade choice (detach linked records, or block deletion while linked records exist).
6. **Blocks the gate?** Yes. 7. **Deferral satisfies it?** Yes.

### WC-05 — grade-status wording
1. **Question:** Gradebook records use the stored value `graded`, which reads like the provider's "Graded" assignment state. Change the wording?
2. **Why it matters:** an open contract defect; it confuses your own score records with provider state.
3. **Recommendation:** show it as **"Scored"** in the UI. The stored value stays `graded` (renaming stored data would need O-2).
4. **If you accept:** a UI label change plus a test in 5.0.0, and the defect closes.
5. **If you reject:** give your preferred label, or keep "Graded" as an accepted wording.
6. **Blocks the gate?** Yes. 7. **Deferral satisfies it?** No: any answer closes it.

### D-2 — accept the seven workspace integration contracts
1. **Question:** Accept `WORKSPACE-INTEGRATION-CONTRACTS.md`, with WC-01, 02, 06 and 09–12 addressed and WC-03/04/05 dispositioned as you answer above?
2. **Why it matters:** NS-INT-001..003 cannot close without your acceptance.
3. **Recommendation:** accept.
4. **If you accept:** NS-INT-001..003 move to "verified" once CI passes.
5. **If you reject:** name the contract or behaviour to change, and I fix it within 5.0.0.
6. **Blocks the gate?** Yes. 7. **Deferral satisfies it?** No.

### D-4 — hosting target and security headers
1. **Question:** Choose where NORTHSTAR 5.0 will be hosted, which decides response headers (`frame-ancestors`, reporting)?
2. **Why it matters:** clickjacking protection (R-11) needs headers, which a meta CSP cannot set.
3. **Recommendation:** defer to **5.0.6 Visual Refinement & Release**, when deployment is actually authorized. Choosing a host now has no effect, because nothing is deployed.
4. **If you accept:** 5.0.0 keeps the build-only meta CSP. R-11 stays open and owned by 5.0.6.
5. **If you reject:** name the host, and I add its header configuration (without deploying).
6. **Blocks the gate?** Not if deferred. 7. **Deferral satisfies it?** Yes.

### D-5 — integrated cross-application architecture package
1. **Question:** Accept `INTEGRATED-CROSS-APPLICATION-DATA-ARCHITECTURE.md` and its contracts as the 5.0.0 architecture baseline? Live-provider sections remain planning for 5.0.1, and nothing in them is implemented or authorized.
2. **Why it matters:** NS-ARCH-003 and NS-GOV-001 need sign-off.
3. **Recommendation:** accept.
4. **If you accept:** those requirements close once CI passes. The CAI decisions are not reopened.
5. **If you reject:** name the section, and I correct it.
6. **Blocks the gate?** Yes. 7. **Deferral satisfies it?** No.

### ADR-0001 — toolchain decision record
1. **Question:** Accept `ADR-0001-WEB-TOOLCHAIN.md` (React 19, TypeScript 5.7 strict, Vite 6, Vitest 4, Playwright, npm with lockfile)?
2. **Why it matters:** NS-ARCH-004.
3. **Recommendation:** accept. It records the stack you already approved.
4. **If you accept:** NS-ARCH-004 closes.
5. **If you reject:** name the choice to revisit. A change would be a new ADR.
6. **Blocks the gate?** Yes. 7. **Deferral satisfies it?** No.

### NSX-028 — legacy 4.4 application
1. **Question:** Should the legacy 4.4 app stay frozen and unchanged, or be retired?
2. **Why it matters:** NS-CAN-012, and the legacy-preservation rule. Retirement would change a product you may still use.
3. **Recommendation:** keep it **frozen** (no changes; its files and data are preserved as now), and decide retirement at **5.0.6**, after 5.0 is released and any legacy data import has been decided.
4. **If you accept:** NS-CAN-012 closes as "frozen; preserved; retirement owned by 5.0.6".
5. **If you reject:** if you want it retired, that becomes a separate, authorized retirement plan. It is not part of 5.0.0.
6. **Blocks the gate?** Not if "frozen". 7. **Deferral satisfies it?** Yes.

### D-6 — physical iPad and manual accessibility sessions
1. **Question:** Will you run the two checklists in `DEVICE-AND-ACCESSIBILITY-QUALIFICATION-CHECKLISTS.md` before 5.0.0 closes (about 35 and 25 minutes)?
2. **Why it matters:** ENV-2 and ENV-3. Some foundation behaviour can only be observed on real Safari: storage quota, Home Screen data, service-worker update, VoiceOver.
3. **Recommendation:** run them now. They are short, and a failure found now is cheaper to fix in the foundation.
4. **If you accept:** send the filled tables. Any failure is fixed and only those checks are re-run.
5. **If you defer:** the gate records an approved deferral of physical-device and manual-AT evidence to 5.0.6. NS-UX-002, NS-UX-003 and NS-OFF-002 close for their automated parts only, with the device parts owned by 5.0.6.
6. **Blocks the gate?** Yes, unless deferred. 7. **Deferral satisfies it?** Yes, because the gate permits a formally accepted deferral, but it is not recommended.

## Not decisions: actions only you can take

| ID | Action | Why |
|---|---|---|
| A-1 | Run `bash apps/web/scripts/qualify.sh` on any machine with internet access, on the delivered commit, and send `qualification-<sha>.log`. Or push the branch yourself and send the `NORTHSTAR Web Qualification` run ID | The npm registry is unreachable from my environment, so real CI qualification can only happen on your side. This is mandatory for the gate and cannot be deferred |
| A-2 | (If D-6 = run now) send the two filled checklists | ENV-2, ENV-3 |
