-- NORTHSTAR 5.0.5.4: personal Canvas access token storage (owner decision D-5054-01). ADDITIVE ONLY: one new table, no
-- change to existing tables or rows. One row per NORTHSTAR account (the Worker has one, "owner").
-- record = JSON CanvasCredentialRecord (apps/web/server/bff/credential-store.ts). The token is never in it in plaintext:
-- only an AES-256-GCM envelope "nscred1.<keyId>.<nonce>.<ciphertext+tag>" bound to the account and the Canvas host. The
-- key that opens it is the Worker secret NORTHSTAR_CREDENTIAL_KEY_G<n>, which is never stored in this database.
CREATE TABLE canvas_credentials (
  account_id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
