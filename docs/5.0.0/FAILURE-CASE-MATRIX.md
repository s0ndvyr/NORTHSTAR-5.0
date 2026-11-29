# NORTHSTAR 5.0 — Phase 5.0.0 Failure-Case Matrix (NSX-016, queue U-4)

**Date:** 2026-11-27 · **Scope:** every in-scope requirement in `PHASE-5.0.0-COMPLETION-REGISTER.md` §4.1 · **Test references:**

| Prefix | Meaning |
|---|---|
| J*n* | Playwright journeys (`TEST-EVIDENCE-MAP.md`) |
| `repo:` | `src/domain/academic-repository.test.ts` |
| `rec:` | `academic-recovery.test.ts` |
| `audit:` | `artifact-audit.test.ts` |
| `rel:` | `artifact-release.test.ts` |
| `evt:` | `academic-events.test.ts` |
| `fa:` | `field-authority.test.ts` |
| `mig:` | `migration-procedure.test.ts` |
| `csp:` | `content-security-policy.test.ts` |
| `study:` | `study-schedule.test.ts` |
| `life:` | `assignment-lifecycle*.test.ts` |
| NODE | `npm run check:architecture` |

**Evidence today is local only** (PW-Q, SHIM, NODE). No case is CI-qualified until ENV-1 clears.

Failure categories: **IN** invalid input · **ST** storage failure · **RC** recovery · **CC** concurrency · **OF** offline · **PM** permission/authority · **DL** data-loss prevention · **IG** integration failure · **SC** scope.

## 1. Matrix

| Requirement | Cat | Failure case | Required behaviour | Automated evidence | Gap |
|---|---|---|---|---|---|
| NS-DATA-001 | IN | Malformed snapshot, broken cross-record link, duplicate id | Rejected as a whole; never partially applied | `repo:` rejects malformed snapshots and broken cross-record relationships | — |
| NS-DATA-001 | IN | Non-finite or invalid numbers, unknown course, invalid status | Command returns the same snapshot | `repo:` rejects non-finite…, rejects an assignment linked to an unknown course, rejects invalid assignment updates | — |
| NS-DATA-001 | IN | Invalid event range or link; invalid score/status combination; non-HTTPS resource URL | Rejected | `repo:` rejects invalid event time ranges…, rejects scores…, rejects non-HTTPS… | — |
| NS-DATA-002 / NS-CAI-004 | PM | Local edit tries to set, change or clear Submitted/Graded | Refused | `repo:` never lets updateAssignment create, change or clear…; `life:`; J2 | — |
| NS-DATA-002 / NS-CAI-004 | PM | Local edit changes an official field of a provider record | Refused; personal overlay still editable | `fa:` (4 cases, negative control) | Real provider records do not exist yet (5.0.1) |
| NS-DATA-002 | PM | Demo calendar event or demo grade record edited or deleted | Refused | `repo:` keeps seeded demo events protected; deletes a personal grade record without allowing demo records to be removed | — |
| NS-DATA-002 | IN | Grade inferred from assignment status | Never | `repo:` creates a personal score record without changing official status; J6 | — |
| NS-DATA-003 | IN | Malformed, unknown-version or invalid backup imported | Rejected; workspace unchanged | `repo:` rejects malformed, unknown-version, and invalid academic backups | — |
| NS-DATA-003 | DL | Backup round trip loses data | Identical snapshot | `repo:` round-trips the complete academic snapshot | — |
| NS-DATA-003 | DL | Older backup with legacy practice history | Preserved on restore | `repo:` preserves legacy local practice history… | — |
| NS-DATA-003 | RC | Migration archive fails, write is interrupted, read-back fails, restore fails | Original stays readable; outcome reported | `mig:` T-M5..T-M9, T-M13, T-M15 (unwired) | Wired migration blocked (O-2) |
| NS-DATA-005 | ST | Storage full (`QuotaExceededError`) during start-fresh or forced replace | Refused, original intact, no partial archive | `rec:` refuses a forced replace when the original cannot be archived; J21 (real quota) | — |
| NS-DATA-005 | ST | Storage blocked or unavailable (private mode, policy) | Distinct state reported; nothing overwritten | `rec:` reports loaded, seeded and storage-unavailable states distinctly; `rec:` reports whether storage accepts writes; J39 (FC-1) | — |
| NS-DATA-005 | RC | Unreadable or truncated stored data | Banner; exact bytes downloadable; retry; archive-first start-fresh | `rec:` (malformed, truncated, future version); J14, J15 | — |
| NS-DATA-005 | RC | Corrupted recovery store | Not overwritten | `rec:` does not archive over a corrupted recovery store | — |
| NS-DATA-005 | DL | Browser eviction of site data | Backup export available; no silent loss | Backup tests; WC-09 | Safari eviction behaviour unmeasured (ENV-2) |
| NS-DATA-006 / NS-MIG-004 | IN | New storage call site or key added without being inventoried | Check fails | NODE (lifecycle and name rules, negative controls) | — |
| NS-DATA-007 | DL | Crash between saving attachment bytes and saving metadata | Orphan reported, removed only after confirmation | J16; `audit:` | — |
| NS-DATA-007 | CC | Another tab links a file after the check, before removal | Re-audit spares it | J17 (negative control) | — |
| NS-DATA-007 | DL | Removal or delete whose save fails or conflicts | Bytes kept while the saved workspace lists them | J22; `rel:` | — |
| NS-DATA-007 | DL | Reset or import while a conflict or recovery copy names the file | Bytes kept | J23; `rel:` | — |
| NS-DATA-007 | RC | Attachment check while saved data is unreadable | Refused; nothing deleted | J18; `audit:` | — |
| NS-DATA-007 | ST | IndexedDB unavailable or a delete fails | Failure reported; Settings can re-check | `rel:` frees unreferenced bytes and reports deletions that fail; J40 (FC-2: IndexedDB unavailable) | — |
| NS-DATA-007 | DL | Binary attachments in backups | Explicitly excluded and stated in the UI | `repo:` excludes IndexedDB binary attachment metadata from portable JSON backups | Archive/restore of bytes awaits O-NSX029 |
| NS-DATA-008 | PM | Personal status vocabulary used for provider state, or the reverse | Separated | `life:`; J2 | v2 schema awaits O-2 |
| NS-STATE-001 | ST | Write interrupted mid-save | Last good snapshot kept | `rec:` keeps the last good snapshot when a write is interrupted | — |
| NS-STATE-001 | RC | Browser restart | Saved workspace restored | `rec:` restores the saved workspace after a browser restart | No journey kills the browser process mid-write |
| NS-STATE-001 | CC | Two tabs edit the same revision | Both sides preserved; first saved; bundle export | `rec:`; J13 | — |
| NS-CAI-002 | IN | Malformed, unknown-type, future-version, forged, duplicate or stale event | Ignored; data unchanged | `evt:`; J36 | — |
| NS-CAI-002 | CC | Storage event arrives before the channel event (race) | No stuck prompt; adopts newer data | J35 (race reproduced and fixed, 25-repeat check) | — |
| NS-CAI-002 | RC | Event received during unreadable-data recovery or with a conflict open | No automatic adoption | J37; J41 (FC-3: while a conflict is open every save is preserved as a conflict, so nothing is published or adopted) | — |
| NS-CAI-002 | IG | BroadcastChannel unavailable or the message is lost | Falls back to the Reload-latest prompt | J13 (second tab without BroadcastChannel) | — |
| NS-CAI-005 | CC | Conflict store unreadable when a new conflict arrives | Not overwritten; saved workspace kept | `rec:` refuses to overwrite a conflict store it cannot read | — |
| NS-CAI-005 | DL | Clearing conflicts drops entries this build cannot read | Unreadable entries kept | `rec:` keeps conflict entries this build cannot validate | — |
| NS-CAI-007 | OF | Edit while offline | Saved locally (no network dependency) | J12; J42 (FC-4: edit offline, reload offline) | — |
| NS-CAI-001 / NS-CAI-010 | IG | Workspace projections disagree after a change | All workspaces read one snapshot | J2–J7, J35 | — |
| NS-ARCH-001 | OF | Offline launch, deep link offline, first offline launch after an update, a deployment that never installs a new worker (found by A-1 run 1), malformed worker build ID | Shell and entry bundle served from cache; every build is a new worker; old caches deleted | J12, J20, J25, J46 (negative controls: the `e17c252` sw.js fails J25/J46) | Confirmed with the real Vite build in A-1 run 2 (`c9ea27f`) |
| NS-ARCH-001 | ST | Asset cache grows without bound | Bounded at 60; shell and entry pinned | J26 (negative control) | — |
| NS-ARCH-002 | IN | Domain imports UI code; unapproved persistence access; network client or HTML sink | Check fails | NODE (5 negative controls) | — |
| NS-SEC-001 | IN | Non-HTTPS or malformed external link | Rejected | `external-links.test.ts`; `repo:` rejects non-HTTPS… | — |
| NS-SEC-001 | IG | Policy violation under the enforced CSP | Journey fails | J24 (negative control); `csp:` refuses unsafe policies | Real libraries under CSP (ENV-1); headers (D-4) |
| NS-SCOPE-001 | SC | Submission, quiz engine, document editor or connectivity claim introduced | Check or journey fails | NODE scope rule; J8, J10; `repo:` seeds flashcards without a quiz question bank; `canvas-adapter.test.ts` | — |
| NS-UX-001 | IN | Colour literal outside tokens, or undefined token | Check fails | NODE (negative controls) | — |
| NS-UX-003 | — | Unnamed control, duplicate id, contrast below AA, missing focus indicator, keyboard trap, overflow at 320 px, small target, motion under reduced motion | Journey fails | J27–J34 (negative controls for contrast, targets, and reduced motion: the `e17c252` App fails J34) | Screen reader, zoom, switch access (deferred to 5.0.6, D-6). F-2 answered by A-1 run 1 (a real defect, fixed in `c97374d`), and the fix confirmed with the real framer-motion in A-1 run 2 |
| NS-UX-002 | — | Layout breaks on iPad portrait or landscape | Journey fails | J11, J30–J33 (emulated) | Physical device (ENV-2) |
| NS-ACAD (foundation slices) | IN | Study rating with an invalid clock | Refused | `study:` | — |
| NS-QUAL-001 | IG | A required gate is skipped in CI | Workflow fails | Workflow definition (REPO) | Not run (ENV-1) |
| NS-OFF-002 | ST | Quota limits differ on iPad Safari | Policy derived from measurement | — | **No evidence**: ENV-2 |
| NS-GOV-002 / NS-GOV-005 | PM | Unauthorized provider, migration or deploy code | Absent | REPO; NODE scope rule | — |
| NS-INT-001..003 | IG | Contract defect between workspaces | Recorded and fixed (WC-01..12) | Per-contract journeys | Owner acceptance (D-2); WC-03/04/05 |

## 2. Requirements with no automated failure-case evidence

| Requirement | Why | What would close it |
|---|---|---|
| NS-OFF-002 | Needs a measured Safari/iPad quota | Device session (ENV-2) |
| NS-ARCH-003, NS-ARCH-004, NS-ARCH-005, NS-GOV-001, NS-GOV-003, NS-GOV-004, NS-GOV-006 | Document and governance requirements | Owner review and repository evidence (no automated failure case applies) |
| NS-DATA-004, NS-QUAL-003, NS-QUAL-004 | Documentation deliverables | Document review |
| NS-MIG-001/002/003/005, NS-CAN-012 | Legacy mapping; the legacy runtime is not exercised by 5.0 tests | Legacy workflow tests (`tests/*.test.mjs`) in the legacy CI; owner disposition (NSX-028) |

## 3. Failure cases added during this review

| ID | Case | Journey | Result |
|---|---|---|---|
| FC-1 | Storage refuses writes from the start of a session | J39 | **Defect found and fixed:** after a reload the app had not yet attempted a save, so it believed storage worked. Attaching then stored bytes in IndexedDB whose metadata could not be persisted (an orphan, and an attachment lost on reload). Attach now probes `isAcademicStorageWritable()` first. The journey fails on the previous `App.tsx` |
| FC-2 | IndexedDB unavailable | J40 | Pass: the failure is reported and no metadata is kept |
| FC-3 | Change from another tab while a conflict is open | J41 | Pass. The first version of this journey could not have failed (its tab had no channel), and was rewritten |
| FC-4 | Edit offline, reload offline | J42 | Pass |
| FC-5 | Process killed mid-write | — | **Not automated at journey level.** `localStorage.setItem` is synchronous and atomic per key, so a kill leaves either the old or the new text. `rec:` covers a truncated write being reported unreadable. A journey would need a persistent browser profile across processes; recorded as a CI enhancement, not a 5.0.0 gap |
