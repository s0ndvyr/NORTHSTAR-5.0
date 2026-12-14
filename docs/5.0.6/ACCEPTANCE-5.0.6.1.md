# NORTHSTAR 5.0.6.1 — Academic Experience Architecture: closure

**Status: closed.** The owner authorized 5.0.6.2 on 2026-12-14 following the successful construction and qualification of 5.0.6.1 (OWNER-DECISIONS-5.0.6.md, D-5062-02).

| Item | Value |
|---|---|
| Application version | **5.0.6**, frozen in `apps/web/release/app-versions.json` on 2026-12-14 (fingerprint `sha256:7cc2e0bc…`) |
| Branch | `development/5.0.6.1-academic-architecture` |
| Last application-code commit | `19b50f553a8a2f64a4afbb99ac3ef10f998cb1ef` |
| Final commit (documentation) | `bf97a6a` |
| Local qualification | `bash apps/web/scripts/qualify.sh` on a clean tree: **ALL STEPS PASSED** (28 steps) for `19b50f5`. 698/698 unit tests and 108/108 Worker tests; browser 136 + 2 skipped, 137 + 1 and 134 + 4 over three builds; 12 Worker journeys (TEST-EVIDENCE-5.0.6.1.md) |
| GitHub | Test-only workflow *NORTHSTAR Web Qualification*, [run 48845132182](https://github.com/s0ndvyr/NORTHSTAR-5.0/actions/runs/48845132182) on `d998655` (same application code as `19b50f5`): **success**. Nothing was deployed by it |
| Compatibility | The accepted 5.0.5.7 build read the data written by 5.0.6 without loss (`evidence/compat-5.0.5.7-result.json`) |
| Deployment | **None.** The preview still serves 5.0.5.7 (`1f3be7c`); production `northstar-505` serves 5.0.5.6 |
| Bundle at closure | JS 904.71/925 raw, 265.36/272 gzip; CSS 134.76/135 raw, 24.10/30 gzip; total 289.45/300 KiB (D-5061-01) |

**Delivered.**
- Model hooks and views under `src/features`.
- The six-tab course workspace and its redirects.
- The course switcher, pinning and Arrange.
- The appearance store `northstar-5-appearance-v1`, with migration from `northstar-theme`.
- Settings in five groups.

Details are in SCOPE-, ARCHITECTURE-, ROUTES-AND-NAVIGATION- and APPEARANCE-STORE-5.0.6.1.md.

**Remaining limitations carried into 5.0.6.2.**
- **Not verified on a physical iPad** (Chromium emulation only).
- The two older course colour fields still exist beside the appearance colour.
- The Settings › Dashboard group is a pointer only.
- The six course tones had no dedicated contrast review (addressed in 5.0.6.2).
- CSS had no headroom.
- The Pinned section showed pinned courses of every lifecycle state. The owner has now decided otherwise (D-5062-01); the change is implemented in 5.0.6.2.

**Handoff into 5.0.6.2.** See HANDOFF-5.0.6.1.md, "5.0.6.2 starting specification", and the 5.0.6.2 authorization.
