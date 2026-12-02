# NORTHSTAR 5.0.2 — Assignment & Coursework Experience

**Status (2026-12-02):** implemented and qualified on the development branch: `qualify.sh` passed all steps on `99fa7ce`.
- **O-2 saved-data upgrade:** authorized by the owner (D-502-01) and enabled in normal builds. No real data has been upgraded yet; that happens per device on the first change in an authorized build.
- **Awaiting:** the owner's decisions D-502-02..04 and formal closure (D-502-05).
- Start with the [closure report](PHASE-5.0.2-CLOSURE-REPORT.md).

## Scope

The scope follows the approved planning. The phase delivers:
- assignment organization and tracking;
- personal deadlines, statuses and priorities;
- coursework visibility and workload;
- course and calendar relationships;
- assignment progress;
- assignment lifecycle coordination.

All of it is built on the 5.0.1 canonical data and provider architecture. Inherited first-class requirements:
- **O-2** (v1→v2 migration);
- **NSX-029** (binary attachment archive/restore);
- **NS-DATA-008** (personal Completed);
- **NS-DATA-004** (schema gaps).

**Not in scope:**
- Canvas replacement, submission, quizzes or a document editor (NS-SCOPE-001);
- the full 5.0.3–5.0.6 scope;
- real Canvas verification (NSX-027).

## Document set

| # | Document | Content |
|---|---|---|
| 1 | this file; [PHASE-5.0.2-ENTRY-ASSESSMENT.md](PHASE-5.0.2-ENTRY-ASSESSMENT.md) | Scope, entry state, work plan |
| 2 | [REQUIREMENTS-COMPLETION-REGISTER-5.0.2.md](REQUIREMENTS-COMPLETION-REGISTER-5.0.2.md); [REQUIREMENTS-TRACEABILITY-5.0.2.md](REQUIREMENTS-TRACEABILITY-5.0.2.md) | Every requirement: source, status, code, tests, qualification, risks; traceability from 5.0.0/5.0.1 IDs |
| 3 | [OWNER-DECISION-REGISTER-5.0.2.md](OWNER-DECISION-REGISTER-5.0.2.md) | D-502-01 approved; D-502-02..05 pending; inherited and engineering decisions |
| 4 | [MIGRATION-EXECUTION-AND-ROLLBACK-RECORD.md](MIGRATION-EXECUTION-AND-ROLLBACK-RECORD.md) | O-2: exact execution plan, safety evidence, rollback, authorization record (D-502-01) |
| 5 | [ATTACHMENT-ARCHIVE-AND-RESTORE-DESIGN.md](ATTACHMENT-ARCHIVE-AND-RESTORE-DESIGN.md) | NSX-029 archive format, restore protocol, cross-store analysis |
| 6 | [DATA-MODEL-AND-LIFECYCLE-CHANGES.md](DATA-MODEL-AND-LIFECYCLE-CHANGES.md); [FIELD-AUTHORITY-MATRIX-5.0.2.md](FIELD-AUTHORITY-MATRIX-5.0.2.md) | v2 model, NS-DATA-004, field authority (generated) |
| 7 | [CROSS-WORKSPACE-INTEGRATION-RECORD.md](CROSS-WORKSPACE-INTEGRATION-RECORD.md) | Behaviour per workspace |
| 8 | [TEST-EVIDENCE-MAP-5.0.2.md](TEST-EVIDENCE-MAP-5.0.2.md); [evidence/](evidence/) | Tests, journeys, negative controls, qualification log |
| 9 | [RISK-REGISTER-5.0.2.md](RISK-REGISTER-5.0.2.md) | Risks and deferrals |
| 10 | [PHASE-5.0.2-CLOSURE-REPORT.md](PHASE-5.0.2-CLOSURE-REPORT.md) | **Owner-facing report and closure recommendation** |

The persistence inventory is updated in `docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md` §12, and the architecture guard enforces it.

## Development

The commands are as in 5.0.1. Qualification: `bash apps/web/scripts/qualify.sh`. It runs the browser suite on three builds:
- the default build (owner-authorized: the upgrade is enabled);
- the CSP-enforced build;
- a `NORTHSTAR_O2_GATE=closed` verification build that may not upgrade. That build shows a permanent banner and must never be used with real data.
