# NORTHSTAR 5.0 — Content-Security-Policy Assessment (apps/web)

**Task:** NSX-025 (security review) · **Requirements:** NS-SEC-001/002 · **Date:** 2026-11-26
**Status (updated 2026-11-27):** Policy implemented as **opt-in and build-only** (`345f8f6`): `src/domain/content-security-policy.ts` builder with safety audit, a Vite plugin active only with `NORTHSTAR_CSP=enforce`, `e2e/csp.pw.mjs`, and a CI step (`41618db`, not run). Default production output carries no policy. Local evidence: with the policy enforced, all 24 journeys pass against the offline qualification bundle, and a deliberately broken policy makes the CSP journey fail. The real framer-motion, lucide-react and react-router-dom were not exercised, so CI evidence is required before the default flips. Original status line: Assessment complete and policy specified. **Not implemented.** Nothing in `apps/web` was changed by this document, and the policy has **not** been run against a real build or browser (no installable dependencies in the authoring environment). Implementation is gated on CI/browser evidence below.

## 1. Finding

`apps/web/index.html` has no CSP (meta or header). The app is a static Vite build; `vite.config.ts` sets `base: "./"` and adds no headers. No workflow deploys `apps/web`, so the eventual host (and whether it can send real response headers) is undecided. A CSP is defense in depth: it limits the impact of an injection bug on a page that holds the student's personal academic data in `localStorage`/IndexedDB.

## 2. What the application actually does (source evidence)

| Capability | Evidence | CSP consequence |
|---|---|---|
| Scripts | One module entry `src/main.tsx`; no `eval`, `new Function`, `innerHTML`, `dangerouslySetInnerHTML`, `<iframe>`, `<object>`, `<embed>` in `src` (grep, 0 matches) | `script-src 'self'` is sufficient for the production build |
| Network | No `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` in app code | `connect-src 'self'` (service worker's own-origin fetches) |
| Fonts | `src/styles.css` line 1: `@import` from `fonts.googleapis.com` (DM Sans, DM Mono, Manrope); font files come from `fonts.gstatic.com` | Needs `style-src https://fonts.googleapis.com` and `font-src https://fonts.gstatic.com`, **or** self-hosting (preferred; see §4) |
| Inline styles | 6 `style={...}` props in `App.tsx`. React and framer-motion set these through the CSSOM (`element.style`), which CSP does not block; only parsed `style=""` attributes and `<style>` elements are restricted | `'unsafe-inline'` should **not** be needed. Must be confirmed in a browser (§5) |
| Downloads | `URL.createObjectURL` + `<a download>` for backup, study guide and artifact files (`App.tsx` 468, 603, 635) | Navigations/downloads of `blob:` URLs are not governed by `connect-src`/`img-src`; no `blob:` source needed |
| Images/media | 0 `<img>`/`<video>`/`<audio>`; icon is same-origin SVG via manifest/link | `img-src 'self' data:` (data: kept for tooling/SVG safety) |
| Service worker | `sw.js` registered from `main.tsx`; same-origin only | `worker-src 'self'`; `manifest-src 'self'` |
| External links | Resource URLs validated HTTPS-only (`external-links.ts`), opened as links | Navigation is not restricted by CSP; handled by the existing validator |

## 3. Recommended policy (production build)

```
default-src 'none';
script-src 'self';
style-src 'self' https://fonts.googleapis.com;
font-src https://fonts.gstatic.com;
img-src 'self' data:;
connect-src 'self';
manifest-src 'self';
worker-src 'self';
base-uri 'none';
form-action 'none';
object-src 'none'
```

If fonts are self-hosted (recommended), remove both Google origins:
`style-src 'self'; font-src 'self'`.

## 4. Compatibility concerns to resolve before implementing

1. **Dev server breaks.** `vite dev` injects an inline React-Refresh preamble script; a meta CSP in `index.html` would block it. Apply the policy to **build output only** (e.g. a Vite `transformIndexHtml` plugin restricted to `apply: "build"`), not the source `index.html`.
2. **Meta CSP cannot do everything.** `frame-ancestors`, `report-uri`/`report-to` and `sandbox` are ignored in a `<meta>` policy. Clickjacking protection and violation reporting need real response headers (host-dependent). Static hosts such as GitHub Pages cannot send headers, so there the meta tag is the only option and clickjacking remains unmitigated. **Owner decision:** target host.
3. **Google Fonts versus offline PWA.** The service worker caches same-origin assets only, so Google-hosted fonts are not available offline and the third-party request is a privacy exposure. Self-hosting needs the font files added to the repo (a separate dependency/asset change). Until then, keep the two Google origins in the policy.
4. **Hidden inline styles.** If any library (framer-motion, React 19 style hoisting) emits a `<style>` element or parsed style attribute, it will be blocked. Not observed in source, but unproven; a build-time test is required.
5. **Vite output.** Vite 6 emits external `<script type="module" crossorigin>` and a CSS `<link>`; no inline script is expected, but the built `dist/index.html` must be inspected after implementation.
6. **Service-worker update safety.** A broken CSP ships with the cached shell; ensure the offline journey and a version bump of `CACHE_NAME` accompany the change so a bad policy is not pinned in cache.
7. **Future provider integration.** Any real Canvas/AI BFF needs an explicit `connect-src` origin added deliberately; this is intentionally not pre-allowed.

## 4a. Residual risk if not implemented

Moderate/low today: the source has no `innerHTML`/eval sinks and React escapes text, so the CSP is defense in depth rather than a fix for a known flaw.

## 5. Implementation and acceptance plan (for a later, evidenced change)

1. Add a build-only Vite plugin that injects the §3 policy into `dist/index.html`.
2. Add a Playwright journey that listens for `securitypolicyviolation` events and `console` errors while visiting every route, exporting a backup, downloading an attachment, toggling theme, and reloading offline; the test must fail on any violation.
3. Add a unit/build test asserting the built `index.html` contains the policy and no inline `<script>`.
4. Run the full existing 13-journey suite in CI; record the run ID here.
5. Re-evaluate real response headers once the hosting target is chosen.

**Evidence status:** assessment is static source analysis only. No policy has been executed in a browser.

## 6. Dev-safe rollout design (added 2026-11-27, still not implemented)

The owner asked that CSP work not wait for the hosting decision and that no policy break the Vite development environment or production. Design that satisfies both:

1. **Build-only injection.** A small Vite plugin with `apply: "build"` and a `transformIndexHtml` hook adds the `<meta http-equiv="Content-Security-Policy">` to `dist/index.html`. `vite dev` is never touched, so React Refresh's inline preamble keeps working. The source `index.html` stays policy-free.
2. **One policy builder, unit-tested.** The policy lives in one pure function (directive map to string) with unit tests that assert: no `unsafe-inline`/`unsafe-eval` in `script-src`, `object-src 'none'`, `base-uri 'none'`, no wildcard sources, and that every origin used by the app is covered. This runs under Vitest with no browser.
3. **Staged rollout without a report-only mode.** A meta policy cannot be Report-Only, so the first step is a CI-only job that builds with the policy enabled (`NORTHSTAR_CSP=enforce`) and runs the full Playwright suite plus a `securitypolicyviolation` listener that fails on any event. Production builds stay policy-free until that job is green; then the flag default flips in a separate, revertible commit.
4. **Fonts.** Keep the two Google origins (`style-src` and `font-src`) until fonts are self-hosted; self-hosting is a separate asset change that also fixes offline typography.
5. **Service worker.** Bump `CACHE_NAME` in the same change as the policy so clients do not pin an older shell, and keep the offline-reload journey in the CSP job.
6. **Failure containment.** Because injection is build-time and flag-gated, a bad policy can only affect a build that opted in; the app's source, dev server and default production output are unchanged until evidence exists.

**Done 2026-11-27:** the plugin, the builder and the CI job (see status). **Previously recorded as not done:** the plugin, the builder and the CI job. None can be verified here (Vite and Playwright browsers cannot run against a built app in this environment). They are the next CSP work package once CI is available; the design above is the specification for them.
