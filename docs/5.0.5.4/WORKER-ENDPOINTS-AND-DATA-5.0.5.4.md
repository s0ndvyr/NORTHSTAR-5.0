# NORTHSTAR 5.0.5.4: Worker endpoints and data model

**Deliverables 7 and 8 of 15.**

The Worker is `northstar-505` (`apps/worker`), and the base path is `/api/northstar/v1`.

Every route below, except `/health` and `/owner/*`, requires an owner session (`northstar_owner` cookie: HttpOnly, SameSite=Lax, Secure on https, 30 days, stored as a SHA-256 hash).

Every state-changing route also requires the custom header `x-northstar-bff: 1` and same-origin signals. No CORS is ever granted.

## 1. Endpoints (deliverable 7)

Rows marked **5.0.5.4** are new or changed.

| Method and path | Auth | Purpose | Responses |
|---|---|---|---|
| GET `/health` | public | Worker name and version | 200 |
| GET `/owner/session`, POST `/owner/login`, POST `/owner/logout`, GET `/owner/audit` | as before | Owner sign-in, unchanged. Login creates the session whose age the reauthentication check uses | as before |
| GET `/connection` | owner | Connection status. **5.0.5.4:** adds `authMode` and `credential {state, savedAt, validatedAt, stateChangedAt}`. It never returns the token or envelope, and the client parser rejects a status containing `token`, `access_token`, `refresh_token` or `envelope` | 200 |
| **POST `/credential`** (5.0.5.4, personal-token mode only) | owner, plus a **sign-in within 15 min**, plus **10 per hour** | Body `{"institution": "<host or https URL>", "token": "<token>"}`, at most 4 KB of JSON. Validates with Canvas, then seals and stores. Returns the status without the token | 200 status; 400 `institution-invalid`, `institution-not-allowed`, `token-format`, `invalid-request`; 401 `owner-auth-required`, `reauthentication-required`, `token-rejected`; 403 `token-forbidden`, `gate-closed`, `invalid-request`; 413; 415; 429 `rate-limited` (with `retry-after`); 502 `canvas-unavailable`, `schema`; 503 `bridge-unavailable`; 504 |
| GET, PUT or DELETE `/credential` | — | Not allowed | 405 |
| POST `/disconnect` | owner | **Token mode:** deletes the stored credential and answers `revocation: "deleted"` (or `"none"`). OAuth mode is unchanged | 200 |
| GET `/provider/read?resource=…` | owner | Allowlisted Canvas read. **Token mode:** the stored token is decrypted on the server for this one request | 200 / 400 / 401 / 403 / 409 / 429 / 502 / 504 |
| GET `/oauth/start`, `/oauth/callback` | owner | **Token mode:** redirect to `/integrations/canvas?canvas=use-token` (no OAuth flow) | 302 |
| `/ai/*` | owner | Unchanged. It cannot reach the credential (tested) | as before |

All JSON answers carry `cache-control: no-store`, `x-content-type-options: nosniff` and `referrer-policy: no-referrer`, and the Worker's security headers apply. The service worker (`public/sw.js`) never caches `/api/`.

### Configuration (`wrangler.jsonc` vars; empty in the committed Stage A)

| Variable | Values |
|---|---|
| `NORTHSTAR_BFF_MODE` | `off` (Stage A) or `canvas` (Stage D) |
| `NORTHSTAR_CANVAS_AUTH` (5.0.5.4) | empty or `oauth`, or `personal-token` |
| `NORTHSTAR_CREDENTIAL_KEY_GENERATION` (5.0.5.4) | empty (= 1), or 1–99 |
| `NORTHSTAR_CANVAS_ORIGIN` | `https://<school host>`: lower case, no path, no port |
| `NORTHSTAR_CANVAS_CLIENT_ID` | OAuth: the numeric id. Personal token: **must be empty** |
| `NORTHSTAR_CANVAS_AUTHORIZATION_RECORD` | Must contain `NSX-027` |
| `NORTHSTAR_CANVAS_RESOURCES` | Subset of the 12, or empty for all |

Secrets:
- `NORTHSTAR_OWNER_PASSPHRASE_HASH`;
- `NORTHSTAR_BFF_SECRET`;
- OAuth only: `NORTHSTAR_CANVAS_CLIENT_SECRET`;
- **personal token: `NORTHSTAR_CREDENTIAL_KEY_G<n>`** (created by the workflow).

## 2. Data model (deliverable 8)

### D1 database `northstar-505`

| Table | Since | Contents |
|---|---|---|
| `owner_sessions` | 0001 | token_hash (SHA-256), created_at, expires_at. **5.0.5.4 reads `created_at`** for reauthentication (no schema change) |
| `bff_sessions` | 0001 | OAuth mode sessions (sealed tokens) |
| `rate_limits` | 0001 | Fixed windows. New bucket `canvas-credential:owner` (3600 s, 10) |
| `audit_events` | 0001 | New event `canvas-credential` with outcome classes (CREDENTIAL-SECURITY-5.0.5.4.md, Part A). Never a token |
| `ai_usage` | 0002 | Unchanged |
| **`canvas_credentials`** | **0003 (5.0.5.4, additive)** | `account_id TEXT PRIMARY KEY` (`"owner"`), `record TEXT NOT NULL` (JSON below), `updated_at INTEGER NOT NULL` |

`record` JSON (`CanvasCredentialRecord`):

```json
{ "accountId": "owner", "tenantOrigin": "https://school.instructure.com",
  "envelope": "nscred1.<keyId>.<nonce>.<ciphertext+tag>",
  "user": { "externalId": "12345", "name": "Student Name" },
  "savedAt": "…", "validatedAt": "…", "state": "active", "stateChangedAt": "…" }
```

- `envelope` is `null` once the state is `invalid`.
- A row that does not parse is treated as absent (fail closed).

### Browser

Unchanged. IndexedDB holds the provider store: Canvas records, overlays and sync runs, with the connection's user label and host. **No token, envelope or key is ever stored in the browser.** Journey J111 inspects all IndexedDB stores, Web Storage, Cache Storage, the DOM and the URL.
