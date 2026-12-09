# Phase 5.0.1 — Provider Integration Architecture and Data Contracts

Deliverables 4 (provider integration architecture) and 5 (data contracts). Requirements: NS-CAN-001, NS-CAN-005, NS-SEC-002, NS-SEC-003, NS-CAI-002, NS-CAI-003, NS-CAI-009. Decisions: CAI-DEC-02; integrated architecture §13 (secure BFF).

## 1. Layers

```
Browser (apps/web/src)                                   Server (apps/web/server)            Provider
┌───────────────────────────────────────────────┐       ┌─────────────────────────────┐     ┌──────────────┐
│ Workspaces ← academic-projection (unified view)│       │ bff/handler.ts              │     │ Canvas tenant│
│   ▲                    ▲                       │       │  routes, CSRF, sessions,    │GET  │ (gated by    │
│ v1 repository    provider-store (+overlays)    │       │  sealed tokens, allowlist,  │────▶│  NSX-027)    │
│ (localStorage)   provider-persistence (IDB)    │       │  cursor signing, refresh    │     └──────────────┘
│                        ▲                       │       │ bff/canvas-allowlist.ts     │     ┌──────────────┐
│                  provider-sync (engine)        │ same- │ bff/config.ts (modes, gate) │     │ Simulated    │
│                        ▲                       │origin │ bff/crypto.ts               │────▶│ upstream     │
│                  canvas-mapping (validation)   │ JSON  │ vite-plugin.ts (dev/preview)│     │ (fixtures,   │
│                  provider-transport ───────────┼──────▶│                             │     │  NOT Canvas) │
└───────────────────────────────────────────────┘       └─────────────────────────────┘     └──────────────┘
```

* **Provider-specific logic is contained.** Canvas paths, scopes and HTTP semantics exist only in `server/bff/canvas-allowlist.ts` and `handler.ts`; Canvas JSON shapes only in `src/domain/canvas-mapping.ts`. Everything above the mapper uses canonical types. A second provider would add a mapper and an allowlist, not change workspaces.
* **The browser never contacts Canvas.** `provider-transport.ts` is the only network module in the app and may only call relative `/api/northstar/v1/...` paths (architecture guard NS-SEC-001/NS-SEC-002 with negative controls). CSP `connect-src 'self'` is unchanged.
* **The existing unconfigured adapter.** `canvas-adapter.ts` (5.0.0) remains as the unconfigured boundary type used by its own test; the 5.0.1 runtime path is bridge probe → sync engine. No adapter exposes a write.

## 2. Closed read vocabulary (`canvas-resources.ts`)

| Resource | Parameters | Canvas GET (server-side only) | Scope key |
|---|---|---|---|
| profile | — | `/api/v1/users/self/profile` | `profile` |
| courses | — | `/api/v1/courses?include[]=term&include[]=teachers&state[]=available&state[]=completed&per_page=50` | `courses` |
| enrollments | — | `/api/v1/users/self/enrollments?state[]=active&state[]=completed&per_page=50` | `enrollments` |
| assignment-groups | course | `/api/v1/courses/:course/assignment_groups?per_page=50` | `assignment-groups/course:<id>` |
| assignments | course | `/api/v1/courses/:course/assignments?order_by=due_at&per_page=50` | `assignments/course:<id>` |
| submissions | course | `/api/v1/courses/:course/students/submissions?student_ids[]=self&include[]=submission_comments&include[]=rubric_assessment&per_page=50` | `submissions/course:<id>` |
| modules | course | `/api/v1/courses/:course/modules?include[]=items&include[]=content_details&per_page=50` | `modules/course:<id>` |
| module-items | course, module | `/api/v1/courses/:course/modules/:module/items?include[]=content_details&per_page=50` | `module-items/course:<id>/module:<id>` |
| pages | course | `/api/v1/courses/:course/pages?per_page=50` | `pages/course:<id>` |
| page-body | course, page | `/api/v1/courses/:course/pages/:page` | `page-body/course:<id>/page:<slug>` (no membership) |
| files | course | `/api/v1/courses/:course/files?per_page=50` | `files/course:<id>` |
| calendar-events | contexts (≤10), startDate, endDate | `/api/v1/calendar_events?type=event&context_codes[]=course_…&start_date&end_date&per_page=50` | `calendar-events/contexts:<ids>` |

Parameters are validated on both sides (`validateReadRequest`): IDs `^[0-9]{1,20}$`, page slugs `^[a-z0-9][a-z0-9_.~-]{0,199}$`, ISO dates; unknown parameters reject the request. Developer-key scopes requested at authorization are exactly the `url:GET|…` scopes of the enabled resources (`canvasScopesFor`).

## 3. BFF route contract (NS-SEC-003, NS-CAN-005)

All routes are under `/api/northstar/v1`. No CORS headers are ever sent; `OPTIONS` answers 405. JSON responses carry `cache-control: no-store`, `x-content-type-options: nosniff`, `referrer-policy: no-referrer`.

| Route | Method | Validation and authorization | Upstream | Errors | Security boundary |
|---|---|---|---|---|---|
| `/connection` | GET | `x-northstar-bff: 1`; `Origin` (if sent) = public origin; `Sec-Fetch-Site` (if sent) = same-origin | none | 403 on failed checks | Returns mode, gate, state, tenant, user name/ID, enabled resources. Never a token |
| `/oauth/start` | GET (top-level navigation) | `Sec-Fetch-Site` none/same-origin; **gate open**; creates/reuses session; 24-byte random `state` (10 min) | redirect to `<tenant>/login/oauth2/auth` with client_id, response_type=code, redirect_uri, state, scope | gate closed → redirect `?canvas=gate-closed` | HttpOnly SameSite=Lax session cookie, Path=/api/northstar/v1, Secure on https |
| `/oauth/callback` | GET | session + exact `state` match within TTL; consumed once; `error` → denied | POST `<tenant>/login/oauth2/token` (authorization_code) | any failure → redirect `?canvas=error` | Tokens sealed AES-256-GCM; **session ID rotated** (fixation defence) |
| `/provider/read` | GET | app header + origin checks; gate open; session with tokens; `validateReadRequest`; resource enabled; optional signed cursor bound to session and scope | one allowlisted GET with `Authorization: Bearer` and `Accept: application/json+canvas-string-ids`; refresh before expiry (2 min margin) and once after a 401; `redirect: manual` | 400 invalid · 401 unauthorized (→ needs reauthorization) · 403 forbidden or gate-closed · 404 not-found · 409 cursor-rejected · 429 rate-limited (+ Retry-After ms) · 502 schema/server-error · 504 timeout/network | One upstream request per session at a time; 20 s timeout; 5 MB limit; `rel="next"` validated (same origin, path and query; only `page`/`per_page` may change) and HMAC-signed; request cost/remaining headers passed through; Canvas 403 "Rate Limit Exceeded" treated as 429 |
| `/disconnect` | POST | app header + origin checks | DELETE `<tenant>/login/oauth2/token` (best effort) | — | Session and sealed tokens forgotten; cookie cleared (Max-Age=0) |
| `/simulated/scenario` | POST | simulated mode only (404 in canvas mode); app header | in-process fixture | 400 unknown scenario | Test/demo control of the simulated upstream |

The only non-GET upstream calls are the three OAuth token operations; the guard enforces this (negative control: a POST read fails the guard).

## 4. Browser ↔ BFF data contracts (`bff-contract.ts`, both sides validate)

* `BffConnectionStatus { bridge: "northstar-bff", contractVersion: 1, mode: "canvas"|"simulated", gate {open, reason, authorizationRecord}, state: disconnected|connected|needs-reauthorization, tenantScope, tenantOrigin (https), user, grantedResources, connectedAt }`
* `BffReadResponse { contractVersion: 1, resource, items, next (opaque ≤ 4 KB) | null, rate { cost, remaining } }`
* `BffError { error { class, status, retryAfterMs, message } }` with the closed `ProviderErrorClass` set.
* A static host that answers `/api/...` with `index.html` is detected (non-JSON) and reported as "no bridge"; no provider request results.

## 5. Modes and configuration (`server/bff/config.ts`)

| Variable | Mode | Purpose |
|---|---|---|
| `NORTHSTAR_BFF` | both | `simulated` or `canvas`; unset → no BFF is mounted |
| `NORTHSTAR_PUBLIC_ORIGIN` | canvas (optional in simulated) | Exact app origin (https; http only for 127.0.0.1/localhost development) |
| `NORTHSTAR_CANVAS_ORIGIN` | canvas | https tenant origin |
| `NORTHSTAR_CANVAS_CLIENT_ID`, `NORTHSTAR_CANVAS_CLIENT_SECRET` | canvas | Developer key (environment only; never in the repository) |
| `NORTHSTAR_BFF_SECRET` | canvas | ≥ 32 random bytes, base64url; HKDF-derived sealing and signing keys |
| `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD` | canvas | Reference of the written NSX-027 authorization. **Absent → gate closed** |
| `NORTHSTAR_CANVAS_RESOURCES` | canvas (optional) | Comma list narrowing enabled reads (least privilege) |

## 6. Runtime adapters

* **Development/preview:** `server/vite-plugin.ts` mounts the handler on `vite dev` / `vite preview` only when `NORTHSTAR_BFF` is set (`npm run dev:simulated`, `npm run preview:simulated`). The Playwright suite runs with `NORTHSTAR_BFF=simulated`.
* **Production:** none. The handler is a standard `(Request) => Promise<Response>` with Web Crypto only, portable to the host chosen at 5.0.6 (D-4). Its session store is in memory; a durable server-side session store is part of that hosting decision (risk R-501-06).

## 7. Simulated provider (fixtures) — not Canvas

`server/fixtures/canvas-fixture-data.ts` and `fixture-canvas.ts` implement a deterministic, in-process upstream with Canvas-shaped responses and real HTTP semantics: OAuth code exchange/refresh/revocation, bearer checks, server-capped `per_page` with `Link` headers, string-ID negotiation, `X-Request-Cost`, 401/403/404/429/5xx, and scenarios (`due-date-changed`, `grade-posted`, `assignment-removed`, `course-concluded`, `rate-limit-once`, `outage-page-2`, `malformed-pages`, `revoke-token`, `expire-token`). Its tenant is `canvas.simulated.northstar.invalid` (`.invalid` cannot resolve). The UI labels it "SIMULATED PROVIDER — NOT CANVAS" on the Canvas page, in the top-bar indicator and in provenance notes. It exists so the real BFF and client code paths are exercised; passing against it is **not** Canvas verification.

## 8. Internal event contract (NS-CAI-002)

`provider-events.ts`: envelope identical to the 5.0.0 academic event (eventId, eventType, eventSchemaVersion 1, entityType `provider-store`, entityId `local`, entityRevision, occurredAt, source, correlationId, causationId, payload of entity references and change kinds only). Types: `provider.records.changed.v1`, `provider.sync.progressed.v1`, `provider.sync.failed.v1`, `provider.conflict.detected.v1`, `provider.conflict.resolved.v1`, `provider.overlay.saved.v1`, `provider.connection.changed.v1`. Channel `northstar-provider-events-v1`. Consumers (generic `createAcademicEventConsumer`) dedupe by eventId and reject stale revisions, then re-read IndexedDB. Payloads are bounded to 200 references and never contain grades, feedback, bodies or notes.

## 9. External update strategy (NS-CAI-003)

Canvas offers no webhook usable by a single-user client in the approved scope, so none is assumed. Updates come from: manual refresh; visible-status refresh (when the app becomes visible and the newest run is older than the chosen interval: manual only, 15, 30 (default), 60 or 180 minutes); reconnect replay of a refresh queued offline; and the initial read after authorization. Incrementality: per-field change detection, page bodies re-read only on demand and flagged stale when `updated_at` moves, concluded courses read once and then kept as history.
