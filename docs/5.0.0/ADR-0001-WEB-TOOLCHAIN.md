# ADR-0001 — NORTHSTAR 5.0 web toolchain

**Status:** Recorded 2026-11-27. The decision itself was approved earlier (Phase 0 Q4 "A"; EFP-DEC-22/23). This record documents the rationale and the alternatives (NS-ARCH-004, NS-ENG-001). **Accepted by the owner on 2026-11-28 (decision ADR-0001).** Changing any choice below needs a new ADR.
**Scope:** `apps/web/` only. Legacy files are untouched.

## Context

NORTHSTAR is a personal, single-user, iPad-first academic organizer.
- It runs as a static PWA, keeps all data local (localStorage and IndexedDB), has no server today, and must work offline.
- Provider integrations (Canvas, AI) are future, server-mediated and not authorized.
- The owner asked for a conventional, maintainable stack rather than novel tooling (EFP-DEC-23).

## Decision (versions as locked in `apps/web/package-lock.json`, lockfile v3)

| Concern | Choice | Locked version | Why |
|---|---|---|---|
| UI | React | 19.3.1 | The most widely maintained component model; good iPad Safari support; approved in Phase 0 |
| Language | TypeScript, `strict`, `noUnusedLocals`/`Parameters`, `verbatimModuleSyntax` | 5.7.3 (`~5.7.3`) | Catches data-model mistakes at compile time; strictness is enforced by `tsc -b` in CI |
| Build/dev | Vite + `@vitejs/plugin-react` | 6.4.6 / 4.7.0 | Fast dev server; static output fits a PWA without a server. `base: "/"` because routes are absolute (see `eff63db`) |
| Routing | react-router-dom (`BrowserRouter`) | 7.18.7 | Standard deep-linkable routes per workspace |
| Motion | framer-motion | 12.43.0 | Route transitions. `MotionConfig reducedMotion="user"` makes them honour the OS setting. CSS rules cannot stop JS-driven animation, and journey J34 runs with a stand-in, so this is **unverified until CI** |
| Icons | lucide-react | 0.468.0 | Tree-shakeable SVG icons; rendered `aria-hidden` |
| Unit tests | Vitest | 4.1.12 | Native ESM/TypeScript; same transform as Vite |
| Browser tests | Playwright Test with Chromium | 1.56.1 (installed ephemerally in CI) | Real browser journeys, offline and service-worker control, downloads, multi-tab |
| Package manager | npm with committed lockfile, `npm ci` in CI | lockfile v3 | Reproducible installs; `npm audit --omit=dev` gate |
| Node | `>=20.19.0` (`engines`); CI uses 22 | — | Current LTS lines |
| Architecture guard | `scripts/check-architecture.mjs` (plain Node, no dependencies) | — | Enforces domain isolation, persistence owners, scope and injection-sink rules (`f2b2eb5`) |

**Deliberately not added:**
- A state library: one canonical snapshot with pure commands suffices (CAI-DEC-01).
- A CSS framework: the existing hand-written design system is kept, and moving it to tokens is queue item U-7.
- A component library: avoids a second design system.
- A backend: no provider is authorized.

## Alternatives considered

| Alternative | Why not chosen |
|---|---|
| Next.js / Remix | Server rendering and server runtime are unnecessary for a local-first PWA, and they add hosting coupling (decision D-4 is still open) |
| SvelteKit / Vue | Viable, but a smaller ecosystem for the approved React-based plan and a change from the Phase 0 decision |
| Jest | Duplicates Vite's transform and needs extra ESM configuration; Vitest shares Vite's pipeline |
| Cypress | Weaker multi-tab, service-worker and offline control than Playwright for the recovery journeys |
| pnpm / Yarn | No need beyond npm. The owner asked for conventional tooling |
| Redux / Zustand | No shared mutable state beyond the single snapshot; would add indirection |

## Consequences

- CI (`northstar-web-qualification.yml`) is the qualifying environment: `npm ci`, typecheck, the architecture guard, audit, Vitest, the build, Playwright, and Playwright again on a CSP-enforced build.
- When the npm registry is unreachable (ENV-1), only interim evidence is possible. That means `e2e/offline-qualification/`: an esbuild bundle with labelled stand-ins, a vitest-compatible shim and a stubbed typecheck. That evidence never qualifies a commit.
- Upgrades go through the lockfile and CI. A major-version upgrade gets its own ADR.

## Verification state

The versions above are read from the lockfile. The toolchain has not been executed from this environment since `71dced0` (ENV-1). The last CI runs that used it are 45744014664 and 45744506192, both on older commits.
