# Phase 5.0.4: Owner Testing Record (owner-reported)

**This is owner-reported testing.** Claude did not see it and did not perform it. No automated workflow performed it. It is recorded as the owner reported it, without adding to it or reading more into it.

## 1. The owner's report

Received with the 5.0.4 closure-preparation assignment on 2026-12-05. The exact time was not recorded. The owner's words, verbatim:

> The owner tested the 5.0.4.2 dashboard in the Codespaces environment and reports:
> * Dashboard operation is working correctly.
> * Switching between cards works.
> * Replacing and interacting with cards works.
> * Moving and rearranging dashboard elements works.
> * Apple Pencil interactions work.
> * Other dashboard functions available during testing were exercised.
> * No dashboard defects were found.

From the same assignment: "The owner has tested the 5.0.4.2 dashboard in the Codespaces environment and reports that the site is working correctly. No dashboard defects have been found."

## 2. What the report covers

| Item | Record |
|---|---|
| Build | **5.0.4.2**, as the owner stated. The owner tested in their GitHub Codespace, built from the 5.0.4.2 handoff (final commit `7e9093e`, qualified application build `96d946b`) |
| Environment | The owner's Codespaces preview. The mention of Apple Pencil means a physical iPad with an Apple Pencil was used for at least part of the testing |
| Result | The dashboard works; **no dashboard defects were found** |
| Areas named by the owner | Overall dashboard operation; switching between cards; replacing cards and interacting with them; moving and rearranging dashboard elements; Apple Pencil interaction; other dashboard functions available during testing |

## 3. What the report does not cover (recorded gaps, not inferred)

| Gap | Detail |
|---|---|
| Build identity line | The top bar or Settings line the owner saw (expected `PREVIEW · 5.0.4.2 · 7e9093e`) was not supplied. Claude cannot read the owner's Codespace, so it cannot confirm which commit the owner's preview was built from beyond the owner's statement "5.0.4.2" |
| Device details | iPad model, iPadOS and Safari versions, date, time and time zone: not supplied |
| Per-item checklist results | The 30-check iPad checklist (IPAD-MANUAL-VERIFICATION-CHECKLIST-5.0.4.md) was **not reported item by item**. No check is marked ✓ in this record |
| "Switching between cards" | The wording does not say which control was used. It may mean switching layouts or modes, replacing a card, or moving focus between cards. It is recorded as stated and is not mapped to a specific check |
| "Other dashboard functions" | Not itemized |
| Not mentioned by the owner, so **no result is recorded** for any of these | VoiceOver; iPadOS text size and Safari zoom; the system Reduce Motion setting; rotation; Light theme; offline (Airplane Mode); persistence after closing the tab; calendar event editing, including the simulated Canvas adjustment and deadlines (checks 17–19); the 40-card check; Safari on other devices |
| Real Canvas | Not part of this testing. Real Canvas cannot be connected until NSX-027. The Codespaces preview offers the **simulated provider**, which is not Canvas |
| Screenshots or recordings | None supplied |

## 4. How the report relates to the checklist (no results inferred)

The table lists which checklist checks the owner's statements concern. It does **not** turn the statements into per-check results.

| Owner statement | Checks it concerns (results not recorded per check) |
|---|---|
| Moving and rearranging dashboard elements works | 4 (move with a finger), 6 (move and resize without dragging), 7 (resize by dragging) |
| Apple Pencil interactions work | 5 (move with Apple Pencil), 28 (Pencil in the editor) |
| Replacing and interacting with cards works | 27 (replace a card); card interaction in 3, 8–10 |
| Switching between cards works | Possibly 2 (modes), 11 and 22–24 (layouts) or 27 (replacement); see §3 |
| Dashboard operation is working correctly; no defects | Overall: checks 1–16 and 21–30 concern the dashboard |

## 5. Effect on the phase records

- **Phase tracker:** "Owner tested" is recorded as **Yes (owner-reported)** for the dashboard workstreams, and "Not reported" where the owner did not mention the area (for example event editing, D4).
- **Risks R-504-01 and R-504-10** (physical iPad verification): **reduced by owner-reported testing** of the areas named in §1, including Apple Pencil. VoiceOver, text size, Reduce Motion and offline remain **unverified on a device**. They are listed as remaining limitations in the closure report, not as defects.
- **Requirement X-11** (physical iPad verification): **owner-reported, general**; per-item checklist results were not supplied.
- **Whether this testing is enough for acceptance is the owner's decision** (Request C, closure report §9).
