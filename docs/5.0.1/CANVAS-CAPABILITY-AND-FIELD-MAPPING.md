# Phase 5.0.1 — Canvas Capability and Field-Mapping Matrix

Deliverable 3. Requirements: NS-CAN-003, NS-CAN-004, NS-CAN-001. Extends the approved `docs/5.0.0/CANVAS-CAPABILITY-AND-AUTHORITY-MATRIX.md` (official documentation research dated 2026-11-25), which remains the evidence source.

## 1. Evidence classes used

As defined in the approved matrix §1. **No capability below is "Verified in target tenant".** "Implemented against fixtures" means the NORTHSTAR code path exists and passes against the simulated upstream; it says nothing about a real institution.

| Capability | Canvas evidence class (approved matrix) | NORTHSTAR status | Tenant verification |
|---|---|---|---|
| OAuth 2.0 code flow, refresh, revocation | Documented contract (OAuth2, Developer Keys) | Implemented against fixtures (`handler.ts`; `bff-security.test.ts`) | V-501-01 (gated, NSX-027) |
| Courses incl. term and teachers | Documented contract; teachers permission-dependent | Implemented against fixtures | V-501-02 |
| Own enrollments with grades | Documented; grade fields permission-dependent | Implemented against fixtures | V-501-02 |
| Assignment groups | Documented (Assignment Groups API; approved matrix §2) | Implemented against fixtures | V-501-02 |
| Assignments | Documented | Implemented against fixtures | V-501-02 |
| Own submission status, comments, rubric assessment | Documented (Submissions API, list for multiple assignments, `student_ids[]=self`); visibility tenant- and permission-dependent | Implemented against fixtures; read-only (OD-501-01) | V-501-03 |
| Modules and module items | Documented | Implemented against fixtures (inline items and follow-up item reads) | V-501-02 |
| Pages (list and show) | Documented | Implemented against fixtures (bodies on demand) | V-501-02 |
| Files (metadata) | Documented; Files tab may be hidden per course | Implemented against fixtures (403 isolated per course) | V-501-02 |
| Calendar events | Documented; context codes and date range | Implemented against fixtures (≤ 10 contexts per read) | V-501-02 |
| Pagination via `Link` rel="next" | Documented (Pagination) | Implemented: opaque, validated, signed cursor; server-capped `per_page` handled | V-501-04 |
| Throttling (429, `Retry-After`, `X-Request-Cost`, `X-Rate-Limit-Remaining`) | Documented (Throttling) | Implemented: sequential reads, bounded backoff, Retry-After honoured, cost recorded | V-501-04 |
| String IDs (`application/json+canvas-string-ids`) | Documented (API overview) | Implemented; unsafe numeric IDs rejected | V-501-02 |
| Webhooks / push | Not established for this use | Not used; bounded refresh instead (NS-CAI-003) | — |
| Any write (POST/PUT/PATCH/DELETE on `/api/v1`) | Excluded (NS-SCOPE-001) | Absent; guard-enforced | — |

## 2. Field mapping

The field-level mapping (every canonical field, its Canvas source field, authority, sensitivity and reconciliation rule) is generated from code in [FIELD-AUTHORITY-MATRIX.md](FIELD-AUTHORITY-MATRIX.md) §3. Mapping rules applied to every value (`canvas-mapping.ts`):

| Input | Rule |
|---|---|
| IDs | digit strings or safe integers → string; anything else rejects the record |
| Timestamps | must carry `Z` or an offset → UTC ISO 8601; zone-less → `null` (unknown) |
| Numbers | points/scores non-negative finite or `null`; grade scores finite or `null` |
| Text (names, titles) | tags removed, entities decoded, control characters removed, length-bounded |
| HTML (descriptions, page bodies, comments, event descriptions) | reduced to plain text and https links (`sanitizeProviderHtml`); scripts, styles, iframes, objects, SVG, handlers and `javascript:` links removed; bounded at 20 000 characters with truncation flag |
| Canvas links | `htmlUrl` kept only when https **and** on the connected tenant's origin (`tenantUrl`) |
| External links | https only (`safeExternalUrl`); opened with `noopener noreferrer` |
| File URLs | signed download URLs never stored; the Canvas UI URL `/courses/:id/files/:id` is used |
| Course name | official `original_name` when the user has a nickname; otherwise `name` |
| Unknown module item type | kept as `Unknown` with the raw type, disclosed as not supported |
| A record failing validation | rejected and counted; its readable ID still counts as "seen" so it is never marked missing; an unreadable ID disables deletion detection for that scope read |
| A page that is not an array (or object for profile/page body) | schema failure: the page is rejected, the scope fails, the previous complete snapshot stays |
