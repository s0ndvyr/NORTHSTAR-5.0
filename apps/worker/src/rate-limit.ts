/**
 * Fixed-window counters in D1 (Addendum §4: "abuse protection, rate limiting"). Counting happens only for login
 * failures and for authenticated API use, so an unauthenticated flood costs no database writes.
 */
export interface RateRule { bucket: string; windowSeconds: number; limit: number }

const windowOf = (rule: RateRule, now: number) => Math.floor(now / 1000 / rule.windowSeconds) * rule.windowSeconds;

export async function countOf(db: D1Database, rule: RateRule, now: number): Promise<number> {
  const row = await db.prepare("SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?").bind(rule.bucket, windowOf(rule, now)).first<{ count: number }>();
  return row?.count ?? 0;
}

export async function hit(db: D1Database, rule: RateRule, now: number): Promise<number> {
  const row = await db.prepare("INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1) ON CONFLICT (bucket, window_start) DO UPDATE SET count = count + 1 RETURNING count")
    .bind(rule.bucket, windowOf(rule, now)).first<{ count: number }>();
  return row?.count ?? 1;
}

/**
 * Atomically counts one attempt unless the window is already at the limit; true when the attempt was counted. Unlike
 * `countOf` followed by `hit`, concurrent requests cannot all pass the check before any of them is counted.
 */
export async function take(db: D1Database, rule: RateRule, now: number): Promise<boolean> {
  const row = await db.prepare("INSERT INTO rate_limits (bucket, window_start, count) VALUES (?1, ?2, 1) ON CONFLICT (bucket, window_start) DO UPDATE SET count = count + 1 WHERE rate_limits.count < ?3 RETURNING count")
    .bind(rule.bucket, windowOf(rule, now), rule.limit).first<{ count: number }>();
  return row !== null && row.count <= rule.limit;
}

/** Gives back an attempt counted by `take` in the same window (a successful sign-in is not a failure). */
export async function release(db: D1Database, rule: RateRule, now: number): Promise<void> {
  await db.prepare("UPDATE rate_limits SET count = MAX(count - 1, 0) WHERE bucket = ? AND window_start = ?").bind(rule.bucket, windowOf(rule, now)).run();
}

/** Seconds until the rule's current window ends. */
export function retryAfter(rule: RateRule, now: number): number {
  return Math.max(1, windowOf(rule, now) + rule.windowSeconds - Math.floor(now / 1000));
}

export async function pruneRateLimits(db: D1Database, now: number): Promise<void> {
  await db.prepare("DELETE FROM rate_limits WHERE window_start < ?").bind(Math.floor(now / 1000) - 86_400).run();
}

/** Login: 5 failures per client per 15 minutes; 30 failures per hour across all clients. */
export const loginRules = (client: string): RateRule[] => [
  { bucket: "login-fail:" + client, windowSeconds: 900, limit: 5 },
  { bucket: "login-fail:all", windowSeconds: 3600, limit: 30 },
];

/** Authenticated API use: 600 requests per owner session per 10 minutes (a full Canvas sync is well under this). */
export const apiRule = (sessionHash: string): RateRule => ({ bucket: "api:" + sessionHash.slice(0, 22), windowSeconds: 600, limit: 600 });

/**
 * 5.0.5.4 Canvas personal-token saves (each one is a validation request to Canvas): 10 per hour for the owner account,
 * durable across isolates. The BFF additionally refuses after 5 failed validations in 15 minutes.
 */
export const credentialRule = (): RateRule => ({ bucket: "canvas-credential:owner", windowSeconds: 3600, limit: 10 });
