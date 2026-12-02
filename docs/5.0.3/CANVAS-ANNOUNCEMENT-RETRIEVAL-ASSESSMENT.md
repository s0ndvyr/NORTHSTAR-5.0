# Phase 5.0.3 — Canvas Announcement Retrieval Assessment

**Outcome: assessed, not implemented. Owner decision D-503-01 = C, DEFER (2026-12-02).** Announcements stay link-only (open the course in Canvas), exactly as in 5.0.1–5.0.2. The BFF allowlist was **not** changed. **NSX-027 still gates all live Canvas access**; nothing here authorizes it.

## 1. What the assignment asked

Assess the official Canvas endpoint and its permissions for course announcements; do not silently expand the allowlist; if an owner decision is needed, document it and ask; if not authorized, record it as deferred.

## 2. Current state (verified in the code)

| Item | State |
|---|---|
| BFF allowlist (`server/bff/canvas-allowlist.ts`) | Read-only GET resources: profile, courses, enrollments, assignment groups, assignments, own submissions, modules, module items, pages, page body, files, calendar events. **No announcements and no discussion endpoint** |
| Scope guard (`scripts/check-architecture.mjs`, NS-SCOPE-001) | Fails the build if the allowlist names `quiz`, `discussion`, `upload` or `conversation` paths, or any non-GET method |
| Module items of type Discussion | Listed in the library and course hub as link-only ("open in Canvas") |
| Course hub text | "Announcements and discussions are not retrieved; open the course in Canvas for them." |

## 3. The official endpoint (Canvas REST API, Announcements)

| Aspect | Assessment |
|---|---|
| Endpoint | `GET /api/v1/announcements` with one or more `context_codes[]=course_<id>` (required). Optional: `start_date`, `end_date`, `active_only`, `latest_only`, `include[]` |
| Developer-key scope (when the institution enforces scopes) | `url:GET|/api/v1/announcements` — a new scope the institution's developer key would have to include |
| Alternative | `GET /api/v1/courses/:course_id/discussion_topics?only_announcements=true` — **not recommended**: it is the discussions resource (the scope guard deliberately excludes discussion paths, and the scope also covers ordinary discussions) |
| Response | Announcements are discussion-topic objects: title, `message` (HTML), `posted_at`, `delayed_post_at`, author display name, `html_url`, `read_state`, attachments metadata, `context_code` |
| Permissions | Returns only what the student can already see in Canvas: course announcements visible to their enrollment and section; delayed (future) announcements are not returned to students; a course can disable or restrict announcements; concluded courses may still list past ones |
| Read state | `read_state` is per user; NORTHSTAR must not mark anything read in Canvas (no write calls) |
| Privacy | `message` is instructor-authored HTML that may name students or contain links; it would be sanitized to text with the 5.0.1 sanitizer (`provider-content.ts`), like page bodies, and attachments would be link-only |

The exact parameter names and scope string must be checked against the institution's Canvas instance documentation when NSX-027 authorizes live access; this assessment is from the public Canvas REST API documentation, not from a live tenant.

## 4. What implementing it would require (not done)

1. **Owner decision D-503-01** to add the read-only announcements endpoint.
2. An allowlist entry: `announcements: { path: "/api/v1/announcements", query: [["context_codes[]", "course_<id>"], ["active_only", "true"], ["per_page", "50"]], scope: "url:GET|/api/v1/announcements" }` (GET only; the scope guard would still reject discussion paths).
3. The institution's developer key including that scope (part of the NSX-027 institutional authorization).
4. Mapping (`canvas-mapping.ts`) to a new provider entity with sanitized text, field-authority rows, simulated fixtures, tests and journeys; a notification type for new announcements.
5. Persisted data: additive provider records only (no workspace migration).

## 5. Decision requested from the owner

> **D-503-01 — Canvas announcements (read-only).** Do you authorize adding the read-only Canvas Announcements endpoint (`GET /api/v1/announcements`, scope `url:GET|/api/v1/announcements`) to the NORTHSTAR server allowlist, to be used only after NSX-027 institutional authorization is granted? **Options:** (A) authorize for a later phase; (B) keep announcements link-only (status quo); (C) defer the question until NSX-027 is resolved.

The owner answered: see §6.

## 6. Owner decision (recorded 2026-12-02)

**D-503-01 — C, DEFER.** Owner's words: "Defer announcement content retrieval until institutional authorization NSX-027 is resolved. Keep announcements link-only. Do not expand the Canvas API allowlist. Do not implement announcement content retrieval. Preserve the existing read-only authority boundaries."

| Consequence | State in the qualified 5.0.3 build |
|---|---|
| Announcement content retrieval | Not implemented |
| Allowlist (`server/bff/canvas-allowlist.ts`) | Unchanged: GET only, no announcements or discussion path; the scope guard still rejects discussion paths |
| What the student sees | Link-only: the course hub says announcements are not retrieved and to open the course in Canvas |
| Read-only authority boundary | Unchanged (NS-CAN-005, NS-SCOPE-001) |
| When to revisit | Only after NSX-027 is resolved, as a new owner decision; §4 lists what that work would involve |
