# NORTHSTAR 5.0.5.4: Canvas API feature inventory and synchronization

**Deliverables 6 and 9 of 15.**

The personal token uses **exactly the same read path** as the developer-key (OAuth) mode:
- the same 12-entry GET-only allowlist (`apps/web/server/bff/canvas-allowlist.ts`);
- the same mapping, sync engine and workspaces.

No endpoint, parameter or response field was added or invented in 5.0.5.4. The token's validation call is the existing, already-allowlisted profile read.

## 1. Inventory (deliverable 6)

"Verified against real Canvas" is **No** for every row: no real Canvas account has been contacted in any phase. The endpoint names and parameters come from the existing allowlist, which cites the Canvas REST documentation; the Canvas documentation hosts are not reachable from this build environment, so nothing was re-verified in 5.0.5.4.

| Feature (WP) | Canvas endpoint (GET) | NORTHSTAR surface | Implemented | Tested (simulated) | Real Canvas verified |
|---|---|---|---|---|---|
| Token validation, identity (WP-05) | `/api/v1/users/self/profile` | Canvas page: "Connected · host", user name | Yes (5.0.5.4) | Yes | No |
| Courses (WP-07) | `/api/v1/courses` (`include[]=term,teachers`, `state[]=available,completed`) | Courses, dashboard, calendar filters | Yes | Yes | No |
| Enrollments and current grade (WP-07) | `/api/v1/users/self/enrollments` | Gradebook "Current" (marked CANVAS) | Yes | Yes | No |
| Assignment groups (WP-07) | `/api/v1/courses/:id/assignment_groups` | Assignment grouping and weights | Yes | Yes | No |
| Assignments and due dates (WP-07) | `/api/v1/courses/:id/assignments` | Assignments, calendar, workload | Yes | Yes | No |
| Own submission status, comments, rubric (WP-07) | `/api/v1/courses/:id/students/submissions?student_ids[]=self` | Submitted/Graded labels, feedback (read-only) | Yes | Yes | No |
| Calendar events (WP-07) | `/api/v1/calendar_events?type=event` | Calendar, next to personal events | Yes | Yes | No |
| Modules and items (WP-08) | `/api/v1/courses/:id/modules`, `…/modules/:id/items` | Course content, resource library | Yes | Yes | No |
| Pages and page body (WP-08) | `/api/v1/courses/:id/pages`, `…/pages/:url` | Course content (sanitized body) | Yes | Yes | No |
| Files, metadata (WP-08) | `/api/v1/courses/:id/files` | Resource library (opens in Canvas) | Yes | Yes | No |
| **Announcements** (WP-08) | none | Link-only | **Deferred** | n/a | n/a |
| **Discussions** (WP-08) | none | Link-only | **Deferred** | n/a | n/a |
| Quizzes | none (title and due date via assignments only) | Link-only | Excluded (NS-SCOPE-001) | n/a | n/a |
| Submitting work, grading, document editing | none | none | Prohibited | n/a | n/a |

### Phase dependency: announcements and discussions (WP-08)

The owner decision **D-503-01** (repeated as Addendum §6) says:
- "Defer announcement content retrieval until institutional authorization NSX-027 is resolved."
- "Keep announcements link-only."
- "Do not expand the Canvas API allowlist."

5.0.5.4 respects it. The allowlist is unchanged, and announcements and discussions remain link-only.

The owner's 5.0.5.4 statement that the school office permits the personal-token use could be the input that resolves NSX-027. It does not by itself change D-503-01. To add announcements or discussions, NORTHSTAR needs **a new explicit owner decision** that:
1. records NSX-027 as resolved (the reference string, see the owner guide);
2. authorizes extending the allowlist with the specific announcement and discussion read endpoints, which would then be verified against the Canvas documentation before implementation.

This is listed as owner action M-6 in the closure report.

## 2. Synchronization (deliverable 9)

Unchanged in design from 5.0.5.3 (`src/domain/provider-sync.ts`). Personal-token mode changes only **how the server authenticates each read**.

| Aspect | Behaviour |
|---|---|
| Trigger | First sync right after the token is saved. After that: manual "Refresh now"; automatic when opened or visible, if older than the setting (default 30 min, checked every minute while visible); reconnect; resume |
| Concurrency | One sync per browser profile (lease across tabs). One upstream request at a time per account on the server (queue `acct:<id>`) |
| Pagination | Canvas `Link: rel="next"`. Each link is validated (same host, path and parameters) and wrapped in an HMAC-signed cursor bound to the account |
| Rate limits | Canvas 429 or 403 "Rate Limit Exceeded" → retry with backoff. Worker API limit 600 requests per 10 min per owner session |
| Errors | 401 → the credential is invalidated (personal tokens cannot refresh) and the sync stops with "Authorization needed". 403 → that scope is "Not permitted". 5xx, timeout or network → retry scheduled. Schema problems → records rejected and counted |
| Storage | Canvas records in the browser's IndexedDB (unchanged). Personal overlays are kept separately and never overwritten by a refresh |
| After a failed sync (5.0.5.4) | The page re-reads the server status, so a token revoked in Canvas is explained at once (found by journey J114) |
| Disconnect | The credential is deleted on the server. Cached records are kept or removed, as the owner chooses. Personal data is always kept |
