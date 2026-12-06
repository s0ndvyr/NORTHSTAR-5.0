-- NORTHSTAR 5.0.5 AI usage ledger (Addendum §8: usage accounting, hard daily cap, fail closed).
-- charged: Neurons counted against NORTHSTAR's daily cap (reserved at the upper bound before a call, then settled to the
-- measured value when the model reports usage). measured: Neurons computed from reported token usage. No content is stored.
CREATE TABLE ai_usage (
  day TEXT PRIMARY KEY,
  charged REAL NOT NULL DEFAULT 0,
  measured REAL NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  refused INTEGER NOT NULL DEFAULT 0
);
