# NORTHSTAR 5.0.7 — owner decisions

Phase: **5.0.7 Academic Life & Productivity Evolution** (owner directive 2026-12-21). Application version **5.0.7**
(docs/VERSIONING-POLICY.md: the first build of a phase is the phase number). Branch `development/5.0.7-academic-life`,
started from `91c34de` (5.0.6.8, deployed to the preview on 2026-12-21; the owner has not yet stated acceptance of 5.0.6.8).

| ID | Date | Decision | Source |
| --- | --- | --- | --- |
| D-507-01 | 2026-12-21 | **Confirmed product decisions (directive §1).** <br>• A/B rotating schedule with an owner-set anchor date and A/B assignment; exceptions, holidays, closures, special schedules and schedule changes never destroy the underlying rotation; A/B is never inferred from the weekday unless the owner configures that. <br>• One unified calendar for school and personal information, with filters, categories, colours and visible sources. <br>• Schedules can be imported (previewed, validated, mapped, reviewed before applying) and built or edited manually. <br>• All workstreams are delivered together, continuously. | Owner directive 2026-12-21 §1 |
| D-507-02 | 2026-12-21 | **JavaScript loads per screen (resolves audit D-4; amends how OD-501-06 measures JavaScript, like D-5068-02 did for CSS).** <br>• Large screens are separate files loaded when opened and precached by the service worker for offline use. <br>• JavaScript budgets measure the first load: entry files, still 990 KiB raw and 294 KiB gzip. <br>• Each on-demand screen file is limited to 80 KiB raw. <br>• Total gzip (320) counts first-load JavaScript plus first-load CSS. <br>• No limit was raised. <br>Owner's choice over raising JavaScript to 1100/326 and total to 352. | Owner answer 2026-12-21 |
| D-507-03 | 2026-12-21 | **Closures pause the A/B rotation by default.** A holiday, closure or other non-school day does not use up a rotation day: if Friday was A and Monday is closed, Tuesday is B. Any single date can still be overridden to a chosen day. | Owner answer 2026-12-21 |
| D-507-04 | 2026-12-21 | **5.0.6.8 badge defect carried into 5.0.7 (policy, not a new decision).** The defect recorded in the 5.0.6.8 deployment check: shared `.cw-status.cw-status` out-ranks world badge styling. It is fixed in 5.0.7 rather than in a separate 5.0.6.9. The owner was asked and gave the 5.0.7 directive instead. | HANDOFF-5.0.6.8.md |
