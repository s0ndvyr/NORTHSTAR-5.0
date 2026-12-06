-- NORTHSTAR 5.0.5 Worker (northstar-505): durable state. No plaintext credential is ever stored:
-- owner session tokens and BFF session identifiers are stored as SHA-256 hashes; Canvas tokens only sealed (AES-GCM).

-- Owner sessions (owner authentication, Addendum §4). token_hash = SHA-256 of the HttpOnly cookie value.
CREATE TABLE owner_sessions (
  token_hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX owner_sessions_expires ON owner_sessions (expires_at);

-- Canvas BFF sessions (BffSessionStore). id_hash = SHA-256 of the BFF session cookie value; record = JSON without the
-- identifier, holding only the sealed token envelope, OAuth state, user label and flags.
CREATE TABLE bff_sessions (
  id_hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  record TEXT NOT NULL
);
CREATE INDEX bff_sessions_created ON bff_sessions (created_at);

-- Fixed-window counters for rate limiting and abuse protection.
CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
);

-- Audit log (auditability, Addendum §4). No secrets, no request bodies, no tokens; clients are an HMAC, not an address.
CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  event TEXT NOT NULL,
  outcome TEXT NOT NULL,
  client TEXT,
  detail TEXT
);
CREATE INDEX audit_events_at ON audit_events (at);
