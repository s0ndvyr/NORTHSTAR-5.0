# NORTHSTAR Application Versioning Policy

**Status: permanent engineering rule** (owner requirement, Phase 5.0.3, 2026-12-02). Applies to every phase and every application update from 5.0.3 on. Every phase handoff must state the application version and confirm this policy was followed.

## 1. The rule

| Build | Version |
|---|---|
| First application build of a phase | the phase number: **5.0.3** |
| First later application update in that phase | **5.0.3.1** |
| Second | **5.0.3.2** |
| Third | **5.0.3.3**, and so on |

The same convention applies to every phase (5.0.2, 5.0.2.1, 5.0.2.2; 5.0.4, 5.0.4.1; …).

1. **Every application-code change after a version is delivered or qualified takes the next patch version.** This includes functional fixes, CSS and other visual changes, behaviour changes, dependency changes and server (BFF) changes.
2. **A version is never reused for different application code**, and an older version is never shown again.
3. **Documentation-only changes do not change the version.** Neither do changes to tests, browser journeys or tooling scripts (they do not change the application).
4. **Git commit identifiers are not versions.** The build shows the commit beside the version (`PREVIEW · 5.0.3 · 83f8a80`); neither replaces the other.
5. **"Development preview" is the channel, not part of the version.** Every build says "PREVIEW" in the top bar and "Development preview — not production" in Settings; a version number never implies a production release.
6. **One authoritative source**: `apps/web/package.json` `"version"` (and its mirror in `apps/web/package-lock.json`, kept equal by `npm`). Nothing else may hard-code the application version.

## 2. Where the version appears (all derived from the one source)

| Surface | How it gets the version |
|---|---|
| Build metadata (`BUILD_INFO.version`) | `vite.config.ts` reads `package.json` at build or dev-server start, validates it, and injects it (`__NORTHSTAR_BUILD__`) |
| Top bar badge | `PREVIEW · <version> · <commit7>` from `BUILD_INFO` |
| Browser tab title | `NORTHSTAR <version> · Preview <commit7>` (set in `main.tsx`) |
| Settings › About this build | `NORTHSTAR <version> · Development preview`, full commit, branch, build time |
| Service-worker build ID and cache name | `<version>-<commit7>-<timestamp>` |
| Workspace archive (`.zip`) | `manifest.json` `appVersion` and the archive README ("by NORTHSTAR <version>") |
| JSON backup (Settings › Export backup) | `appVersion` (since 5.0.3; informational, import never depends on it) |
| Domain tests (no build) | `"unknown"` — deliberately not a number |

Not application versions (do not confuse): the stored data **schema version** (1 or 2), archive and export **format versions**, the root `VERSION` file (the **5.0.0 project baseline marker**, created at Phase 0; historical, not the running application's version), and the root `release.json` / root `package.json` `0.4.32` (the frozen **NORTHSTAR 4.4** application and its deployments).

## 3. How it is enforced

| Safeguard | What it catches |
|---|---|
| `vite.config.ts` → `assertAppVersion()` | A malformed version (e.g. `5.0.3.0`, `v5.0.3`) stops the build and the dev server |
| `scripts/app-version.test.mjs` (in `npm run test`, so in `qualify.sh` and CI) | • `package.json` and `package-lock.json` disagree<br>• **the version is behind the newest phase folder `docs/5.0.N`** (the 5.0.3 incident)<br>• **the application code differs from what the ledger recorded for the current version** — once a version is frozen, a code change requires the next version<br>• a version reused, versions out of order, an older version coming back, a version bump with no code change<br>• a hard-coded version literal anywhere in `src/`, `server/` or `public/` |
| Version ledger `apps/web/release/app-versions.json` | Records each version with a fingerprint of the application code (`scripts/app-version.mjs`: `src/`, `server/`, `public/`, `index.html`, `vite.config.ts`, tsconfig files, `package.json` and `package-lock.json` without their version fields; tests excluded) |
| Browser journeys | The top bar, title and Settings show the `package.json` version; the archive manifest and JSON backup carry it (`workspaces.pw.mjs` preview identity, `coursework.pw.mjs` J61 and J64) |
| `qualify.sh` | Prints the application version beside the commit and tree, and runs `npm run version:status` as a step |

## 4. Workflow

| Situation | Do this |
|---|---|
| Starting a new phase (e.g. 5.0.4) | Create `docs/5.0.4/`, set `"version": "5.0.4"` in `apps/web/package.json` and run `npm install` (updates the lockfile), then `npm run version:record` |
| Working on a version that has **not** been delivered or qualified | Change the code, then `npm run version:record` (updates the fingerprint) |
| Qualifying or handing a build to the owner | `npm run version:freeze` before the qualified commit, so the delivered code is fixed under that version |
| Any application change after that | `npm run version:bump` (5.0.3 → 5.0.3.1), make the change, `npm run version:record`, then qualify and `npm run version:freeze` |
| Documentation-only change | Nothing; the version stays |
| Checking | `npm run version:status` |

`version:record` refuses to overwrite a frozen version's fingerprint, and `version:bump` refuses while the current version is not yet frozen, so a delivered version cannot silently gain different code.

## 5. History

- 5.0.0–5.0.2: the version was set per phase in `apps/web/package.json` by hand.
- **Incident (2026-12-02):** Phase 5.0.3 builds up to `83f8a80` still displayed **5.0.2** because `package.json` was not updated; the owner saw 5.0.2 in the Codespaces preview while reviewing 5.0.3. The browser journey compared the screen with `package.json` itself, so it could not notice. Corrected to **5.0.3**, and the safeguards above were added. The ledger records 5.0.2 (fingerprint of `99fa7ce`) and 5.0.3, and names the incident.
