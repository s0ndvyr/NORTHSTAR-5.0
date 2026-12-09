# Phase 5.0.1 — Canvas Authentication Architecture Review (4.4 token vs 5.0.1 OAuth)

**Purpose:** owner decision C (2026-11-30) asks to keep the 5.0 architecture, to support both simulated and real Canvas, and to evaluate API-token authentication alongside OAuth. This review compares the two using the actual code. **No real district Canvas connection was made or verified.**

## 1. What NORTHSTAR 4.4 actually does (source-level inspection, frozen code)

| Aspect | 4.4 behaviour | Source |
|---|---|---|
| Credential | A **Canvas personal access token** the student generates in Canvas (Account → Settings → Approved Integrations → New Access Token), plus the school URL | `index.html` connect form (`#canvasUrl`, `#canvasToken`, checklist "Generate a fresh Canvas access token…"); `scripts/premium.js:1839` |
| Where the token lives | In the **browser**. Optionally "remembered" in the `northstar-secure-vault` IndexedDB database, encrypted with AES-GCM under a non-extractable Web Crypto device key. The code itself states this "is not a defense against XSS or malicious same-origin JavaScript". An old plaintext `canvas_token` localStorage key is removed at startup | `scripts/vault.js`; `scripts/premium.js:18–54` |
| How Canvas is called | From the browser with `Authorization: Bearer <token>`, either directly to the school or through the self-hosted Cloudflare Worker `canvas-bridge/worker.js`. The Worker pins `CANVAS_ORIGIN = https://nnps.instructure.com` and `ALLOWED_ORIGIN = https://s0ndvyr.github.io`, checks the path and payload, and **forwards the browser's bearer header** | `canvas-bridge/worker.js:4–5, 155–183` |
| Permissions | **Unscoped**: a personal token carries all of the student's Canvas permissions. Its reads include courses, assignments with submissions, assignment groups, discussion topics and quizzes; it also performs **writes** (submissions, uploads, quiz attempts, discussion posts) | `scripts/canvas-sync.js`, `scripts/premium.js`, `scripts/submissions.js`; worker write routes |
| Expiry, refresh, revocation | No refresh flow. The token lasts until the expiry the student chose (or indefinitely). "Disconnect" erases it from the device; revoking it at Canvas is a manual step for the student | `scripts/premium.js:2180` |
| Institutional involvement | **None technically**: no developer key and no administrator action. Policy authorization was never established (NS-CAN-011 was raised in 5.0.0 for this reason) | — |

## 2. What NORTHSTAR 5.0.1 does

OAuth 2.0 authorization-code flow through the server-side BFF:
- **Developer key:** requires one issued by the institution, with **enforced read-only `url:GET|…` scopes**.
- **Tokens:** kept only server-side and sealed with AES-GCM. Access tokens last about 1 hour and are refreshed by the BFF; the refresh token is revoked on disconnect.
- **Browser:** never holds a credential, only an HttpOnly session cookie.
- **Allowlist:** an exact GET allowlist with no writes.
- **Gate:** NSX-027 keeps real Canvas closed until the written authorization reference is configured.

See PROVIDER-INTEGRATION-ARCHITECTURE.md and SECURITY-PRIVACY-AND-PERMISSIONS.md.

## 3. Comparison

| Criterion | Personal access token (4.4 model) | OAuth 2.0 with developer key (5.0.1) |
|---|---|---|
| Can a student set it up alone? | Usually yes, if the institution allows students to create tokens. Some institutions restrict or disable this; institution-dependent, unverified for NNPS | **No:** a Canvas administrator must create and enable a developer key. This is the main practical barrier for a single student |
| Least privilege | **Not available at the token.** The token can do everything the student can. Read-only is enforceable only by NORTHSTAR's own allowlist | **Yes:** enforced scopes are limited to the 12 GETs; Canvas itself refuses anything else |
| Lifetime and refresh | Long-lived, no refresh. A leak stays useful until it expires or is revoked | 1-hour access tokens with a server-side refresh token; revocation endpoint used on disconnect |
| Where the secret would live in 5.0 | Must be server-side (BFF), never in the browser. 4.4's browser-held token is incompatible with NS-SEC-002 | Server-side, sealed (implemented) |
| Who can use it | Anyone who can reach a BFF configured with the token acts **as the student**, so the BFF itself would need an owner login | Each browser authorizes with the student's own Canvas sign-in; the session is bound to that authorization |
| Revocation | By the student in Canvas settings; NORTHSTAR can only forget it | NORTHSTAR revokes on disconnect; the student can also revoke the integration in Canvas |
| Canvas guidance | Canvas documents manual token generation for accessing your own account (testing or personal scripts) and OAuth for applications used by others (Canvas OAuth2 documentation, "manual token generation"; to be re-confirmed against the current page) | The documented model for applications |
| Instructure API Policy (NS-CAN-011) | Applies; a token is not authorization by itself | Applies |
| Writes possible at Canvas | Yes (unscoped); NORTHSTAR must block them | No (scopes) |

## 4. Missing or regressed compared with 4.4

| 4.4 capability | 5.0.1 status | Classification |
|---|---|---|
| Real connection using only a school URL and a personal token, without an administrator | **Not available**: 5.0.1 requires a developer key (OAuth) | **Regression in practicality.** Architecture gap: owner decision OD-501-07 |
| Courses, assignments, assignment groups, submission status, profile | Available; also modules, pages, files, enrollment grades, calendar, feedback and rubric assessments | Improved |
| Discussion topics and quizzes lists | Link-only (scope decision; announcements deferred to 5.0.3, owner decision B) | Intentional |
| Submissions, uploads, quiz attempts, discussion posts | Removed (NS-SCOPE-001) | Intentional |
| "Remember connection on this device" | Replaced: the server-side session lasts 30 days; no credential is stored in the browser | Intentional; safer |
| Last snapshot available offline | Provider store in IndexedDB, with freshness labels | Improved |

## 5. Recommendation

1. **Keep OAuth 2.0 through the BFF as the primary real-Canvas method.** It is least-privilege, refreshable and revocable, and keeps credentials out of the browser.
2. **Add personal-access-token mode as a second, explicitly limited BFF mode** (proposed `NORTHSTAR_CANVAS_AUTH=personal-token`), because a district developer key may not be obtainable by a student. It should meet all of these conditions:
   - The token is entered once through a BFF-served form (or a server-side environment secret), sealed server-side, and never returned to or stored in the browser.
   - The BFF enforces the same read-only allowlist, since the token itself cannot be scoped. The architecture guard already forbids non-GET upstream calls.
   - **The BFF must authenticate its own user before serving this mode**, because the token represents the student to anyone who can reach the BFF. Acceptable without extra login only when the BFF is bound to 127.0.0.1 or the Codespace port-forward of the owner's own Codespace; a hosted deployment needs an owner login. This ties to D-4 (5.0.6).
   - Disconnect forgets the token, and the UI tells the student to delete it in Canvas (Approved Integrations). NORTHSTAR cannot revoke a manually generated token without a write it does not have.
   - The NSX-027 gate applies unchanged.
3. **Do not revert to the 4.4 browser-held token.** It conflicts with NS-SEC-002, and it combined an unscoped token with write paths.
4. Implementation of (2) is **not part of 5.0.1 closure**. It adds an authentication surface and depends on the hosting and app-login decision. The recommendation is to implement it in the next phase that enables a real connection, after OD-501-07.

## 6. What remains unverified (cannot be verified without authorization and credentials)

- Whether NNPS allows students to create personal access tokens, and with what expiry limits.
- Whether NNPS will issue a developer key, and with which enforced scopes.
- The Instructure API Policy classification of this single-user use (NSX-027 / NS-CAN-011).
- Every live behaviour V-501-01..05 (TEST-EVIDENCE-MAP-5.0.1.md §4).

## 7. Owner decisions arising

| ID | Decision | Recommendation |
|---|---|---|
| OD-501-07 | Approve adding a personal-access-token BFF mode, with the conditions in §5.2, in the phase that enables a real connection | Approve for a later phase; not 5.0.1 |
| OD-501-02 | (Existing) live Canvas access needs the written authorization (NSX-027) | Unchanged |
