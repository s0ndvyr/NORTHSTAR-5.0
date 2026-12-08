# NORTHSTAR 5.0.5.4: credential lifecycle, encryption and key management

**Deliverables 4 and 5 of 15.**

Code:
- `apps/web/server/bff/crypto.ts` (envelope);
- `credential-store.ts` (record);
- `handler.ts` (lifecycle);
- `apps/worker/src/d1-credential-store.ts`, `migrations/0003_canvas_credentials.sql` (storage).

## Part A: credential lifecycle (deliverable 4)

```
            enter token (POST /credential, fresh sign-in ≤ 15 min)
                 │
   validate: GET {configured host}/api/v1/users/self/profile (Bearer, no redirects)
        │ 401/403/other/timeout                     │ 200 + numeric id
        ▼                                           ▼
  nothing stored, error class            ACTIVE: envelope sealed + stored
  (5 failures / 15 min → 429)                 │            │             │
                                         read 401      decrypt fails   owner disconnects
                                              ▼            ▼             ▼
                                   INVALID (envelope    UNREADABLE    record DELETED
                                    erased, no more     (kept, never  (owner told to delete
                                    requests)            sent)         it in Canvas too)
                                              └────────────┴──── new token replaces the record
```

| Event | Server action | Owner sees | Audit outcome (`canvas-credential`) |
|---|---|---|---|
| Save, first time | Validate, seal, store | "Connected with your personal token" | `connected` |
| Save, replacement | Validate the new token. On success replace the record; on failure the old one stays | Same | `replaced` / `validation-*` |
| Canvas refuses at save | Nothing stored | NORTHSTAR's message (never Canvas's text) | `validation-failed`, `validation-forbidden`, `validation-unavailable`, `validation-schema`, `validation-timeout`, `validation-network` |
| Institution mismatch | Refused before any request | "set up for <host> only; not sent anywhere" | `institution-refused` |
| Too many attempts | 429 | "Too many attempts" | `rate-limited` |
| Session older than 15 min | 401 `reauthentication-required`; signed out | Sign in again, then paste again (the token was not kept) | `reauthentication-required` |
| Canvas answers 401 to a read | Envelope erased; state `invalid` | "Your token stopped working" | `revoked-detected` |
| Envelope will not open | State `unreadable`; nothing sent | "Your saved token cannot be used" | `decrypt-failed:<malformed, unknown-key or authentication-failed>` |
| Read with previous-generation key | Re-sealed with the current key | Nothing visible | `re-encrypted` |
| Disconnect | Record deleted | Approved Integrations guidance | `deleted` |

No audit or log entry contains the token, part of it, the envelope or an authorization header. Logs carry the route, status and outcome class only.

**Where the token exists:**
- In the browser, only in the password field while it is typed. On submit it is copied into one request body, and the field state is cleared at once.
- In the Worker, only in memory during validation and during each read.

It is never in Web Storage, IndexedDB, Cache Storage, the URL, React state after submit, logs, analytics, GitHub or the repository.

## Part B: encryption (deliverable 5)

| Property | Implementation |
|---|---|
| Algorithm | AES-256-GCM (Web Crypto), 128-bit tag, verified on every decryption |
| Nonce | 96 bits from `crypto.getRandomValues`, new for every seal (tested: two seals of the same token differ) |
| Key derivation | HKDF-SHA-256 from the 32-byte secret `NORTHSTAR_CREDENTIAL_KEY_G<n>`; salt `northstar-credential-v1`, info `canvas-personal-token-aes-gcm`. The key is non-extractable |
| Key id | 48-bit HKDF output (info `canvas-personal-token-key-id`). It identifies the generation without revealing the key |
| Envelope | `nscred1.<keyId>.<nonce>.<ciphertext+tag>` (base64url). The version prefix allows a future format |
| Associated data | `nscred1|<keyId>|canvas-personal-token|<accountId>|<canvasOrigin>`: account-bound and host-bound |
| Separation | The key is a Worker secret, separate from `NORTHSTAR_BFF_SECRET` (OAuth sealing and cursor signing). The ciphertext is in D1. Neither is in the repository |

## Part C: key management

| Topic | Procedure |
|---|---|
| **Provisioning** | The deploy workflow creates `NORTHSTAR_CREDENTIAL_KEY_G<n>` at Stage D with personal-token auth, only if it is missing. It is 32 random bytes generated on the runner, masked, sent to `wrangler secret put` through standard input, and never displayed. An existing key is never overwritten, because overwriting it would make the stored token unreadable. |
| **Access** | Only `apps/worker/src/bff.ts` reads the key variables (`credentialEnv`). A test proves that the AI modules and the other Worker modules do not. |
| **Rotation** (routine, or a suspected key exposure) | 1. Raise `NORTHSTAR_CREDENTIAL_KEY_GENERATION` in `wrangler.jsonc` (for example "" → "2") on the branch.<br>2. Deploy. The workflow creates `NORTHSTAR_CREDENTIAL_KEY_G2`, and G1 stays as the previous generation.<br>3. The next Canvas read re-seals the record under G2 (audit `re-encrypted`).<br>4. After that, G1 can be deleted in the Cloudflare dashboard (Workers › northstar-505 › Settings › Variables and Secrets). |
| **Compromise of the key** | Treat the token as exposed:<br>1. Delete the token in Canvas (Account › Settings › Approved Integrations).<br>2. Disconnect in NORTHSTAR.<br>3. Rotate as above.<br>4. Create a new Canvas token and save it. |
| **Compromise of the token** | Delete it in Canvas, then disconnect in NORTHSTAR. NORTHSTAR detects the revocation on its next read and erases its copy. |
| **Loss of the key** (secret deleted) | The stored token becomes `unreadable` and is never sent. Recovery: save the token again, which creates a new envelope under the current key. No data other than the token is affected. |
| **Recovery of the token from NORTHSTAR** | Not possible by design: there is no endpoint that returns it. |
