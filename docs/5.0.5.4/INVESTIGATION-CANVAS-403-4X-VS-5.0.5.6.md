# Investigation — Canvas 403 on personal-token connect: NORTHSTAR 4.x vs 5.0.5.6

Date: 2026-12-09. Scope: investigation only. No code, configuration, schema or deployment change.
Production at the time: `northstar-505` Worker reports `{"version":"5.0.5.6"}`; bundle carries commit `28f840b`
(deploy run 48358442365, job "Deploy to northstar-505" succeeded 2026-12-09T19:16:09Z).

## 1. Recovered 4.x evidence

The 4.x Canvas connection is fully recoverable from this repository:

| Artifact | What it shows |
|---|---|
| `canvas-bridge/worker.js` (Worker `northstar-bridge`) | Browser held the token and sent `Authorization: Bearer …` to the bridge; the bridge re-sent it to `https://nnps.instructure.com` with `Accept: application/json`, **`User-Agent: <the browser's own User-Agent>`** (fallback `NORTHSTAR-bridge/1.1`), `redirect: 'manual'`, status passed through unchanged. |
| `scripts/premium.js` `canvasPage()` / `pullCanvas()` | No separate validation call. "Connect" = run a full pull, then remember the token (`pullCanvasExclusive(creds)` then `setCredentials(creds)`, line 1847). First request: `GET /api/v1/courses?enrollment_state=active&enrollment_type=student&include[]=total_scores&include[]=current_grading_period_scores&include[]=grading_periods`, then per course `assignments?include[]=submission`, `quizzes`, `discussion_topics`. `GET /api/v1/users/self` (not `/profile`) used only for the user id. |
| Commit `ddc13a9` (2026-11-17) | "preserve browser user agent through Canvas bridge": fixed `NORTHSTAR-bridge/1.1` → forwarded browser UA. Reason not recorded in the commit. |
| Engineering log, 4.4.7.7 (commits `fa214c7`, `a6771d7`, `20aaae1`) | **Live diagnostic: Worker 0.4.17 got HTTP 403 from `nnps.instructure.com` with zero redirects.** The only material difference from the previous Worker was that 0.4.17 omitted the browser User-Agent on that request. |
| Engineering log, 4.4.7.8 | **Live result after restoring the browser UA (Worker 0.4.18): "The school Canvas endpoint now accepted the initial request."** |
| Engineering log line 862 | Owner-reported physical-iPad acceptance: real Canvas assignment PDFs opened in NORTHSTAR (reads through the bridge worked). |

## 2. Side by side

| Aspect | 4.x bridge | 5.0.5.6 BFF (`handler.ts`) |
|---|---|---|
| Caller of Canvas | Cloudflare Worker `northstar-bridge` | Cloudflare Worker `northstar-505` |
| Base URL | `https://nnps.instructure.com` | `https://nnps.instructure.com` (same) |
| Method | GET (plus writes, since removed) | GET only |
| Authorization | `Bearer <token>` (from browser, per request) | `Bearer <token>` (decrypted server-side) — equivalent |
| Accept | `application/json` | `application/json+canvas-string-ids, application/json` |
| **User-Agent** | **owner's browser UA (iPad Safari)** | **none set** — no `user-agent` anywhere in `apps/web/server` or `apps/worker/src` |
| Content-Type | only on writes | none on GET (same) |
| Redirects | manual; 3xx → 502 | manual; 3xx → unavailable (same) |
| Validation | none separate; first courses page | profile → courses (`per_page=1`) → enrollments (`per_page=1`) |
| Query on courses | `enrollment_state`, `enrollment_type`, `include[]` | `include[]=term&include[]=teachers&state[]=available&state[]=completed&per_page=1` |
| 403 interpretation | passed through to the browser trace | **any 403** that does not contain "rate limit exceeded" → `forbidden`; content type, `server`, `cf-ray`, `www-authenticate` and the JSON error shape are never looked at |
| Pagination | `Link` header | `Link` header (signed cursors) |
| Diagnostics | per-request trace in the debug panel | audit outcome only (`validation-forbidden`); no per-probe metadata |

Every other material difference (Accept variant, query parameters, endpoint choice) is ruled out or weakened by the fact that **all three** probes failed identically, including `users/self/enrollments` with a minimal query. The one difference that applies to every request equally is the missing User-Agent.

## 3. What the 403s establish

Establish:
- Requests reached something answering for `nnps.instructure.com` (no 401, no timeout, no redirect).
- All three probes got 403 without the text "rate limit exceeded".

Do **not** establish:
- That Canvas saw or recognized the token. An edge (Cloudflare/WAF) 403 happens before authentication. The production message "Canvas recognized this token" is not supported by the evidence the code collects.
- That the token lacks permission. The owner's token is unscoped (no scope checkboxes, C3 review §Permissions): it carries all the student's own permissions. A student can read their own profile, courses and enrollments; 4.x read courses with the same kind of token. A real Canvas permission 403 on all three own-data endpoints would be anomalous.
- Content type, `server`, `cf-ray`, `cf-mitigated`, `www-authenticate`, or the body. None are recorded. Production logs are not readable from this session (no Cloudflare credential; no Workers observability configured), and the owner audit log holds only `validation-forbidden`.

## 4. Most likely root cause

**The Worker's Canvas requests carry no browser User-Agent, and the edge in front of `nnps.instructure.com` refuses them with 403 before Canvas authenticates the token. 5.0.5.6 then misreports that edge 403 as a Canvas permission refusal.**

Confidence: **high that this is the leading cause, not proven.** Evidence: the same host, from a Cloudflare Worker, returned 403 to a request without the browser UA and accepted it once the UA was restored (4.4.7.7 → 4.4.7.8, live). 5.0.5.6 sends no UA on any Canvas request. All three different endpoints fail identically. The 5.0.5.6 fix (profile → courses → enrollments fallback) did not address this, which explains why it changed nothing for the owner.

Secondary, independent defect (certain): the 403 classifier treats any 403 as a Canvas permission refusal.

Not tested from this session: the container's network policy refuses `nnps.instructure.com`, and its IP is not a Worker IP anyway, so a local reproduction would not be representative.

## 5. Smallest justified correction (proposed, not implemented) — 5.0.5.7

1. **Diagnostics (required, so the next attempt proves or disproves the cause).** For each validation probe, audit only: probe name, status, content-type family (`json`/`html`/`other`), presence flags for `server: cloudflare`, `cf-ray`, `cf-mitigated`, `www-authenticate`, and — only when the body is Canvas JSON — whether `errors[0].message` matches one of a fixed set (`user not authorized to perform that action`, `Invalid access token`, `Rate Limit Exceeded`), else `other`. Never the token, header values, body text, URLs with ids, or profile data.
2. **Classification.** A 403 is `forbidden` only if it is JSON with Canvas's error shape. A non-JSON or Cloudflare-marked 403 becomes a new `edge-blocked` outcome with an honest message ("The school's Canvas server refused the request before checking the token. Nothing was saved.").
3. **User-Agent.** Send the requesting browser's User-Agent (the request that triggers the call, as 4.x did) on Canvas-origin requests only: validation probes and sync reads. Every Canvas call in 5.x is triggered by an owner request (no cron), so a browser UA is always available. Never on any other host; never logged.

No change to the allowlist, methods, encryption, schema, D1, or configuration.

## 6. Tests required before release

- Unit: JSON Canvas 403 → `forbidden`; HTML 403 with `server: cloudflare`/`cf-ray` → `edge-blocked`; 403 "Rate Limit Exceeded" → throttled; 401 → unauthorized; message for each.
- Unit: User-Agent sent equals the incoming request's UA on validation and on every allowlisted read; absent when the incoming request has none (fallback constant), never sent to a non-Canvas host; the token and UA never appear in any `config.log` event (log capture assertion).
- Unit: diagnostics record only the enumerated fields; negative control with a body containing a token-like string and a profile name proves neither reaches the log.
- Fixture scenario `edge-403-without-ua`: fixture Canvas returns HTML 403 when the UA is missing and 200 otherwise; Worker journey connects successfully.
- Negative control: the 5.0.5.6 handler fails the new tests.
- Full qualification (Vitest, browser passes, Worker tests and journeys, CSP pass, bundle budgets, audit) and GitHub qualification; guarded deploy with owner approval.

## 7. Classification of the issue

**Application code**, with the trigger being an **intermediary (edge) behavior** in front of the school's Canvas. Not a token defect, not a scope problem, and no evidence of institutional policy blocking the owner. Remains undetermined until a 5.0.5.7 diagnostic records the actual 403's content type and edge markers.
