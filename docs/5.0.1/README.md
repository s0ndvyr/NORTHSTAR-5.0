# NORTHSTAR 5.0.1 — Academic Data & Canvas Intelligence

**Status (2026-11-30): qualified** — `qualify.sh` passed all steps on `412f955` (tree `3e8367d`). **Awaiting the owner's formal closure approval.** Live Canvas verification remains gated by NSX-027. Start with the [closure report](PHASE-5.0.1-CLOSURE-REPORT.md).

## Document set (instruction §6 M)

| # | Deliverable | Document |
|---|---|---|
| — | Phase entry, baseline verification, authorization boundaries | [PHASE-5.0.1-ENTRY-AND-BASELINE.md](PHASE-5.0.1-ENTRY-AND-BASELINE.md) |
| 1, 2 | Canonical schema, entity catalogue, relationships | [CANONICAL-SCHEMA-AND-ENTITY-CATALOGUE.md](CANONICAL-SCHEMA-AND-ENTITY-CATALOGUE.md) |
| 3 | Canvas capability and field-mapping matrix | [CANVAS-CAPABILITY-AND-FIELD-MAPPING.md](CANVAS-CAPABILITY-AND-FIELD-MAPPING.md) |
| 4, 5 | Provider integration architecture; data contracts | [PROVIDER-INTEGRATION-ARCHITECTURE.md](PROVIDER-INTEGRATION-ARCHITECTURE.md) |
| 6, 7 | Field authority matrix; provenance (generated table) | [FIELD-AUTHORITY-MATRIX.md](FIELD-AUTHORITY-MATRIX.md) |
| 8 | Synchronization state machines | [SYNCHRONIZATION-STATE-MACHINES.md](SYNCHRONIZATION-STATE-MACHINES.md) |
| 9 | Conflict and reconciliation | [CONFLICT-AND-RECONCILIATION.md](CONFLICT-AND-RECONCILIATION.md) |
| 10 | Offline operation | [OFFLINE-OPERATION.md](OFFLINE-OPERATION.md) |
| 11 | Security, privacy and permissions | [SECURITY-PRIVACY-AND-PERMISSIONS.md](SECURITY-PRIVACY-AND-PERMISSIONS.md) |
| 12, 13 | Data lifecycle, retention, migration and recovery | [DATA-LIFECYCLE-RETENTION-AND-RECOVERY.md](DATA-LIFECYCLE-RETENTION-AND-RECOVERY.md) |
| 14 | Course content coverage matrix (generated table) | [COURSE-CONTENT-COVERAGE-MATRIX.md](COURSE-CONTENT-COVERAGE-MATRIX.md) |
| 15 | Requirements traceability and implementation register | [REQUIREMENTS-TRACEABILITY-5.0.1.md](REQUIREMENTS-TRACEABILITY-5.0.1.md) |
| 16 | Decisions and retirement register | [DECISIONS-AND-RETIREMENT-REGISTER-5.0.1.md](DECISIONS-AND-RETIREMENT-REGISTER-5.0.1.md) |
| 17 | Risk register | [RISK-REGISTER-5.0.1.md](RISK-REGISTER-5.0.1.md) |
| 18 | Implementation status | [IMPLEMENTATION-STATUS-5.0.1.md](IMPLEMENTATION-STATUS-5.0.1.md) |
| 19 | Test evidence map | [TEST-EVIDENCE-MAP-5.0.1.md](TEST-EVIDENCE-MAP-5.0.1.md) |
| 20 | Phase 5.0.1 completion register | [PHASE-5.0.1-COMPLETION-REGISTER.md](PHASE-5.0.1-COMPLETION-REGISTER.md) |
| 21 | README and development instructions | this file; [apps/web/README.md](../../apps/web/README.md) |
| — | Owner's secure Canvas authorization procedure | [CANVAS-AUTHORIZATION-PROCEDURE.md](CANVAS-AUTHORIZATION-PROCEDURE.md) |
| — | Implementation handoff (historical, 2026-11-29) | [IMPLEMENTATION-HANDOFF-5.0.1.md](IMPLEMENTATION-HANDOFF-5.0.1.md) |
| — | J48 qualification failure: root cause and resolution | [J48-ROOT-CAUSE.md](J48-ROOT-CAUSE.md) |
| — | Canvas authentication architecture review (4.4 token vs OAuth) | [CANVAS-AUTHENTICATION-ARCHITECTURE-REVIEW.md](CANVAS-AUTHENTICATION-ARCHITECTURE-REVIEW.md) |
| — | Qualification log and acceptance screenshots | [evidence/](evidence/README.md) |
| — | **Owner-facing closure report** | [PHASE-5.0.1-CLOSURE-REPORT.md](PHASE-5.0.1-CLOSURE-REPORT.md) |

The approved planning baseline is unchanged and remains authoritative: `docs/5.0.0/CROSS-APPLICATION-INTELLIGENCE-PLANNING.md`, `CROSS-APPLICATION-DATA-CONTRACTS-AND-STATE-MACHINES.md`, `CANONICAL-ACADEMIC-DATA-MODEL.md`, `CANVAS-CAPABILITY-AND-AUTHORITY-MATRIX.md`, `OFFLINE-CACHE-RETENTION-AND-RECOVERY-POLICY.md`, `INTEGRATED-CROSS-APPLICATION-DATA-ARCHITECTURE.md`, `DECISIONS-AND-RETIREMENT-REGISTER.md`, `REQUIREMENTS-TRACEABILITY.md`.

## Development quick start

```bash
cd apps/web
npm ci
npm run dev:simulated        # app + simulated provider BFF (not Canvas) on http://127.0.0.1:5173
# Settings → View Canvas status → Connect Simulated provider
npm run typecheck && npm run check:architecture && npm test
npm run build && npm run check:bundle   # budgets: scripts/bundle-budget.mjs (JS 800/250, CSS 125/30, total gzip 300 KiB)
npm install --no-save --package-lock=false @playwright/test@1.56.1 && npx playwright install --with-deps chromium
npx playwright test          # starts `vite preview` with the simulated BFF
```

Real Canvas: [CANVAS-AUTHORIZATION-PROCEDURE.md](CANVAS-AUTHORIZATION-PROCEDURE.md) (requires the NSX-027 written authorization first).
