# NORTHSTAR 5.0.1 — Implementation Handoff

> **Historical (2026-11-29).** Superseded for closure purposes by [PHASE-5.0.1-CLOSURE-REPORT.md](PHASE-5.0.1-CLOSURE-REPORT.md) (2026-11-30). The figures below describe the handoff commit `4b000de`.

**Phase 5.0.1 — Academic Data & Canvas Intelligence: Implementation Complete (2026-11-29).** Not qualified and not closed. Live Canvas is not verified and stays gated by NSX-027.

## 1. Executive summary

NORTHSTAR now keeps one canonical, source-aware representation of the student's academic environment.
- **Data model.** Official Canvas records (courses, terms, enrollments with grades, assignment groups, assignments, the student's own submission status with feedback and rubric, modules and items, pages, files, calendar events) live in a new, additive, versioned store. Each record carries field-level provenance, a lifecycle, history and freshness.
- **Personal data.** The student's plans and notes for those records are separate NORTHSTAR overlays. A provider refresh cannot overwrite them, and they cannot change an official value.
- **Workspaces.** Every workspace renders one unified view of local and Canvas data.
- **Canvas access.** It is read-only through a server-side BFF: OAuth, sealed tokens, CSRF defences and an exact GET allowlist.
- **Synchronization.** Sync is checkpointed, retried within bounds and isolated per scope.
- **Conflicts and offline.** Conflicts are preserved for review. Offline edits are queued and reconciled when connectivity returns.
- **Content coverage.** Unsupported content is disclosed in the product.
- **Testing.** Everything is exercised against a deterministic simulated provider that is never presented as Canvas. The real tenant path is complete but closed by the NSX-027 gate until the written authorization exists.

## 2. Commits and identity

| | Commit | Tree |
|---|---|---|
| Starting baseline (5.0.0 closure) | `c4b0442c22e66bc3d27ba7ff0c53fd2807508247` | `9b6ca81b343f3b6c8247e56281ba6084bb13eeb2` |
| Branch attach (tree unchanged) | `7bb3cfa` | `9b6ca81…` |
| Last code commit (final development run) | `0c66ae36caccf92c27e2b6e197ad06ad62439c98` | `7466d5a512c6e97b34e292ac53840cb7636af83e` |
| Handoff commit | the commit that adds this file (documentation only after `0c66ae3`) | see the bundle's START-HERE |

Commit history since the baseline (`git log --first-parent --oneline c4b0442..HEAD`):

```
<handoff>  docs(5.0.1): completion register and implementation handoff
0c66ae3 fix(5.0.1): show the device-data panel only when a connection or personal Canvas data exists
9fb08ed docs(5.0.1): traceability and implementation register, decisions and retirement, risks, status, test evidence map, index
0858ef5 docs(5.0.1): field authority, coverage, capability, sync, conflict, offline, security and lifecycle documents; retire the unconfigured adapter
e0acc37 docs(5.0.1): entry/baseline record, canonical schema catalogue, provider architecture, Canvas authorization procedure
3817d38 feat(5.0.1): provider data lifecycle: personal-data export/restore, integrity check, recovery download
c9b45bd test(5.0.1): provider browser journeys J47-J55; dashboard and assistant intelligence; fixes found
f3ab52b fix(5.0.1): keep IndexedDB access inside the provider persistence owner (NS-MIG-004 guard)
72dfdb8 feat(5.0.1): integrate canonical Canvas data across every workspace
125e0ca feat(5.0.1): unified workspace projection, content coverage, workload and assistant contracts
7c1c9e5 security(5.0.1): read-only Canvas BFF, NSX-027 gate, simulated upstream and extended guard
52dc1b5 feat(5.0.1): canonical provider data layer, read-only sync engine and provider store
7bb3cfa chore(git): attach the 5.0.1 branch to its pre-existing remote pointer (tree unchanged)
```

## 3. Branch and repository state

- Branch `claude/northstar-5-0-1-impl-re525z`, working tree clean.
- **Not pushed:** GitHub refuses pushes with HTTP 403 (the Claude GitHub App lacks push access, R-501-09). The branch is delivered as a verified git bundle with a complete history.
- `origin/northstar-5.0.0-development` (at `71dced0`) and the qualifying commit `c9ea27f` are untouched.
- The legacy 4.4 runtime is unchanged (legacy check passes).
- Nothing was deployed.

## 4. Workstreams completed

A–M all implemented; see IMPLEMENTATION-STATUS-5.0.1.md. Scope boundaries held:
- no native submission, quiz engine, discussion posting, document editor or LTI launch (NS-SCOPE-001);
- no full 5.0.2–5.0.6 product scope (Calendar, Dashboard Studio and AI received data contracts and minimal surfaces only);
- no multi-user architecture, no hosting decision, no production deployment.

## 5. Requirements traceability

REQUIREMENTS-TRACEABILITY-5.0.1.md:
- NS-CAI-001..010: Implemented and dev-verified against the simulated provider.
- NS-CAN-001..005 and NS-SEC-002/003: Implemented.
- NS-CAN-011: enforced in code; its external decision is still open.
- No row is Canvas-verified or qualified.

## 6. New and changed architecture

See PROVIDER-INTEGRATION-ARCHITECTURE.md for the diagram.
- **New domain modules:** `provider-model`, `field-authority-matrix`, `provider-content`, `canvas-resources`, `canvas-mapping`, `provider-store`, `provider-sync`, `provider-persistence`, `provider-transport`, `bff-contract`, `academic-projection`, `academic-intelligence`, `content-coverage`, `provider-events`, `provider-lifecycle`.
- **New UI:** `src/provider/useProviderStore.ts`, `src/provider/ProviderViews.tsx`.
- **New server code:** `server/bff/*` (handler, config, crypto, allowlist), `server/fixtures/*` (simulated upstream), `server/vite-plugin.ts`.
- **Changed:**
  - `App.tsx`: projection, provider panels, overlay routing, Canvas page.
  - `academic.ts`: `RecordSource` with `canvas`; nullable `dueAt`/`pointsPossible` for provider records; helpers.
  - `academic-repository.ts`: canonical provider references accepted in link fields.
  - `academic-events.ts`: generic consumer.
  - `workspace-intelligence.ts`, `ai-assistance.ts`: undated work handling.
  - `sw.js`: never handles `/api/`.
  - `vite.config.ts`: BFF plugin.
  - `playwright.config.mjs`: simulated BFF.
  - `check-architecture.mjs`: new rules.
  - CI triggers.
- **Retired:** `canvas-adapter.ts` and its test.

## 7. New and changed data models

- **New:** IndexedDB `northstar-5-provider-v1` (schema 1), holding records, overlays, conflicts, operations, checkpoints, runs, history and settings (CANONICAL-SCHEMA-AND-ENTITY-CATALOGUE.md; inventory §11).
- **Unchanged:** the v1 snapshot schema (O-2).
- **New persistent names:** the IndexedDB database, the BroadcastChannel `northstar-provider-events-v1` (not persistent), and the BFF HttpOnly cookie `northstar_bff_session`.

## 8. Provider integration status

| State | Status |
|---|---|
| Provider adapter and architecture | Implemented |
| Mocked/simulated provider | Implemented and used by all tests and journeys; labelled not-Canvas |
| Real authenticated Canvas connection | **Not performed** (NSX-027 gate) |
| Successfully synchronized real Canvas account | **Not performed** |

## 9. Synchronization and conflict behaviour

- **Synchronization:** read-only state machine with the approved 14 states; opaque checkpointed cursors with resume; bounded jittered retry with Retry-After; 401, network loss and 403 handled without retry loops; per-scope isolation; field-level change detection; unavailable → tombstoned after repeated evidence; archive/restore of concluded courses.
- **Conflict kinds:** concurrent overlay edits, official change after a personal plan, orphaned overlays, ambiguous identity.
- **Conflict handling:** the review state machine records every transition; there is no last-write-wins, and an official value can never be written into an overlay.

## 10. Offline and recovery behaviour

- **Offline:** full cached reads offline; personal edits saved locally move from pending to reconciled once connectivity returns; queued refresh is replayed on reconnect.
- **Storage pressure:** quota eviction removes rebuildable cache only.
- **Recovery:** personal-data export and restore (checksum, staged preview, idempotent, conflict-preserving); integrity verification; read-only raw download when the store cannot be read; interrupted reads resume.

## 11. Security and permission implementation

See SECURITY-PRIVACY-AND-PERMISSIONS.md.
- Tokens are server-side only (AES-GCM) and the session is rotated after authorization.
- Requests are protected by a custom header, Origin/Sec-Fetch-Site checks and no CORS.
- The BFF uses an exact allowlist with least-privilege `url:GET` scopes and signed, scope-bound cursors.
- Provider HTML is reduced to text, and links are tenant/https-checked.
- Logs are redacted, permission-denied reads are isolated, and revocation and disconnect are handled.
- The guard enforces the network and read-only rules.

## 12. Cross-workspace integration

- **Dashboard:** official schedule changes, workload with labelled assumptions, source footnote.
- **Assignments:** official record panel and personal plan.
- **Courses:** official course panel, modules, pages and files with coverage labels.
- **Calendar:** institution events; deadlines projected from assignments.
- **Gradebook:** official read-only grades (Graded) alongside personal records (Scored, WC-05).
- **Resources:** Canvas pages, files and links.
- **Study Lab, Review Center, Calendar, Gradebook:** can link personal records to Canvas courses and assignments.
- **AI Workspace:** permission-filtered context contract; no model call.
- **Top bar:** sync indicator.
- **Cross-tab:** propagation through provider events.

## 13. Development test results (commit `0c66ae3`)

| Check | Result |
|---|---|
| Typecheck | Clean |
| Architecture guard | Passed; negative controls fail as expected |
| Vitest | 226/226 |
| Bundle | Passed (JS 648.64/650 KiB raw) |
| Playwright, default build | 54 passed, 1 expected CSP skip |
| Playwright, CSP enforced | 55 passed |
| Production audit | 0 vulnerabilities |
| Legacy check | Unchanged |

These are development checks, not formal qualification. Full detail: TEST-EVIDENCE-MAP-5.0.1.md and the completion register §3.

The 5.0.0 documentation-consistency tool (`docs/5.0.0/tooling/check-doc-consistency.py`, not part of CI or `qualify.sh`) now reports count differences, because it compares the closed 5.0.0 records with the grown repository. This is expected; the 5.0.0 records were deliberately not rewritten.

## 14. Known limitations

- **R-501-04:** the JS bundle margin is about 1.4 KiB; this needs OD-501-06 before 5.0.2.
- **R-501-05:** a state change during a route transition can make framer-motion remount the entering page, which drops half-typed input. It is mitigated, not fixed.
- **R-501-06:** the BFF session store is in memory, so a restart requires reauthorization.
- **R-501-07:** local data is plaintext at rest.
- **Announcements and discussions:** link-only (OD-501-05).
- **Numeric defaults:** provisional (OD-501-03).
- **Simulated-only evidence:** every Canvas behaviour has been verified only against the simulated upstream.

## 15. External verification still required

- V-501-01..05 on the authorized tenant (TEST-EVIDENCE-MAP-5.0.1.md §4).
- D-6 physical iPad and manual assistive-technology checks, including the provider surfaces (5.0.6).

## 16. Remaining blockers

- NSX-027 written authorization: external.
- GitHub push access: owner.

Neither blocks the formal qualification of the implementation.

## 17. Owner decisions required

| Decision | Urgency |
|---|---|
| OD-501-06 bundle budget model | Before 5.0.2 |
| OD-501-02 live access | External; recording the authorization reference |
| OD-501-03 numeric defaults | Non-blocking |
| OD-501-05 announcements | Non-blocking |
| How to treat live-tenant verification at 5.0.1 closure: verify, or record it as a gated deferral | At closure |

## 18. Updated risk register

See RISK-REGISTER-5.0.1.md:
- R-16 and R-23 mitigated;
- R-17 reduced;
- R-22 open (external);
- R-501-01..11 new.

## 19. Updated completion register

See PHASE-5.0.1-COMPLETION-REGISTER.md: all §14 criteria met, and the open items are listed.

## 20. Recommended final qualification sequence

See PHASE-5.0.1-COMPLETION-REGISTER.md §4 for detail.
1. Restore the branch.
2. Run `qualify.sh` or CI on the delivered commit.
3. Take the owner decisions.
4. Run the optional authorized live verification.
5. Do the manual spot checks.
6. Hold the closure review.

## 21. Reproduce the development environment

```bash
# restore the branch from the delivered bundle (or fetch it from GitHub once pushed)
git fetch northstar-5.0.1-full.bundle claude/northstar-5-0-1-impl-re525z:claude/northstar-5-0-1-impl-re525z
git checkout claude/northstar-5-0-1-impl-re525z
cd apps/web
nvm use 22                       # Node 22, as CI
npm install --global npm@11.6.2  # npm as CI
npm ci
npm run typecheck && npm run check:architecture && npm test
npm run build && npm run check:bundle
npm install --no-save --package-lock=false @playwright/test@1.56.1 && npx playwright install --with-deps chromium
npx playwright test                                         # default build (1 expected CSP skip)
NORTHSTAR_CSP=enforce npm run build && npx playwright test  # CSP enforced
bash scripts/qualify.sh                                     # the full formal sequence, from a clean tree
npm run dev:simulated                                       # try it: Settings → View Canvas status → Connect Simulated provider
```

---

## GitHub-style summary and description

**Summary:** NORTHSTAR 5.0.1: canonical academic data layer and read-only Canvas intelligence (implementation complete; live Canvas gated by NSX-027).

**Description:**

Implements Phase 5.0.1 — Academic Data & Canvas Intelligence on top of the Phase 5.0.0 closure (`c4b0442`).

- **Canonical data layer:** an additive IndexedDB provider store with namespaced string IDs, field-level provenance, a lifecycle (active/unavailable/tombstoned/archived) and history. A unified projection feeds every workspace. NORTHSTAR personal overlays are structurally separate from official fields (CAI-DEC-01/03).
- **Read-only Canvas integration:** a host-neutral BFF with OAuth 2.0, sealed tokens, CSRF defences, an exact GET allowlist, least-privilege scopes, signed cursors and redacted logs. The NSX-027 gate refuses live access until the written authorization is recorded (NS-SEC-002/003, NS-CAN-011).
- **Synchronization:** sequential, checkpointed and resumable, with bounded retry and Retry-After, per-scope failure isolation, change and deletion detection, and visible status everywhere (CAI-DEC-02, NS-CAI-003/008).
- **Conflicts and offline:** never silently overwritten; review state machine; offline edits queued and reconciled; personal-data export and restore; integrity check (CAI-DEC-04/05).
- **Content coverage:** matrix generated from code and disclosed in the UI.
- **Simulated provider:** a deterministic stand-in for development and tests, labelled "not Canvas" throughout.
- **Tests:** 82 new Vitest cases (2 retired with the unconfigured adapter), now 226 in total; nine new browser journeys (J47–J55). The extended architecture guard has negative controls.
- **Not included (by approved decision):** v1 → v2 migration (5.0.2), attachment archive/restore (5.0.2), course archive/hide (5.0.3), hosting and headers, device checklists and legacy retirement (5.0.6).
- **Not verified:** any real Canvas tenant. Formal qualification and closure are pending.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_013NQLquSZBxwN7vuLzbQqPJ
