/**
 * The single NORTHSTAR diagnostic sanitizer (5.0.5.7). Every diagnostic event is sanitized when it is recorded, again when
 * stored data is loaded, and the whole report again before export. It is shared by the browser and the Worker.
 *
 * It removes: values of sensitive keys (tokens, secrets, passwords and passphrases, cookies, authorization, credentials,
 * ciphertext envelopes, signatures, sessions, private keys, API keys); bearer values; Canvas personal-token shapes
 * (`<digits>~<chars>`); JWTs; `key=value` secrets; NORTHSTAR cookie values; e-mail addresses; URL query strings; long
 * mixed-case high-entropy strings. It bounds depth, keys, array length and string length.
 * Kept on purpose: lowercase hex (commit SHAs, UUIDs), short identifiers, numbers and booleans.
 */
export const REDACTED = "[redacted]";

export type SafeValue = string | number | boolean | null | SafeValue[] | { [key: string]: SafeValue };

const MAX_STRING = 500;
const MAX_DEPTH = 4;
const MAX_KEYS = 40;
const MAX_ITEMS = 25;

/** Key names whose values are never kept, whatever they contain. */
const SENSITIVE_KEY = /(token|secret|passw|passphrase|cookie|authoriz|credential|apikey|api[-_]?key|private|envelope|cipher|signature|bearer|session|^key$|^keys$|^auth$|^body$|^payload$|^plaintext$)/i;
/** Diagnostic field names that look sensitive but only ever hold a state or a count (no secret value). */
const SAFE_KEYS = new Set([
  "credentialState", "tokenConfigured", "sessionState", "keyGeneration", "previousKey", "sessionAuthenticated",
  "credentialSavedAt", "credentialValidatedAt", "credentialProfile", "credentialKeyGeneration", "authMode", "authOutcome",
  "sessionExpiresAt", "tokenFieldCleared",
]);

/** True when a key's value must be dropped. */
export function isSensitiveKey(key: string): boolean {
  return !SAFE_KEYS.has(key) && SENSITIVE_KEY.test(key);
}

const TEXT_RULES: Array<[RegExp, string]> = [
  // (?!\[redacted\]): sanitizing is idempotent; a value that was already redacted is not redacted again (J126 found
  // "Bearer [redacted]]]]" after an event was sanitized on record, on revive and on export).
  [/\b(bearer|basic)\s+(?!\[redacted\])[^\s"'&,;)}\]]+/gi, "$1 " + REDACTED],
  [/\b\d{1,10}~[A-Za-z0-9]{16,}\b/g, REDACTED],
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, REDACTED],
  [/\b(access_token|refresh_token|token|api_key|apikey|secret|client_secret|password|passphrase|code_verifier|signature|cookie|authorization)(\s*["']?\s*[:=]\s*["']?)(?!\[redacted\])[^\s"'&,;)}\]]+/gi, "$1$2" + REDACTED],
  [/\b(northstar_[a-z_]+|__Host-[A-Za-z0-9_-]+)=(?!\[redacted\])[^;\s"']+/g, "$1=" + REDACTED],
  [/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}/g, "[email]"],
  [/(https?:\/\/[^\s?#"'<>]+)\?(?!\[query removed\])[^\s#"'<>]*/gi, "$1?[query removed]"],
];

/** Long runs of base64/base64url-like characters that mix upper case, lower case and digits (secrets, keys, tokens). */
const HIGH_ENTROPY = /[A-Za-z0-9+/_=-]{24,}/g;
const mixed = (run: string) => /[A-Z]/.test(run) && /[a-z]/.test(run) && /[0-9]/.test(run);

/** Sanitizes free text (messages, labels, titles). */
export function sanitizeText(value: string, max = MAX_STRING): string {
    let text = String(value).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ");
  for (const [pattern, replacement] of TEXT_RULES) text = text.replace(pattern, replacement);
  text = text.replace(HIGH_ENTROPY, run => (mixed(run) ? REDACTED : run));
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

/** Bounds of a sanitized structure. Events use the defaults; a whole exported report allows longer lists and more depth. */
export interface SanitizeLimits { maxDepth: number; maxItems: number; maxKeys: number }
const DEFAULT_LIMITS: SanitizeLimits = { maxDepth: MAX_DEPTH, maxItems: MAX_ITEMS, maxKeys: MAX_KEYS };
export const REPORT_LIMITS: SanitizeLimits = Object.freeze({ maxDepth: 9, maxItems: 1000, maxKeys: 80 });

/** Sanitizes any value into a bounded, JSON-safe structure. Errors keep their name and sanitized message only. */
export function sanitizeValue(value: unknown, depth = 0, limits: SanitizeLimits = DEFAULT_LIMITS): SafeValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return sanitizeText(value);
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "function" || typeof value === "symbol") return null;
  if (value instanceof Error) return { name: sanitizeText(value.name, 80), message: sanitizeText(value.message) };
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  if (depth >= limits.maxDepth) return "[depth limit]";
  if (Array.isArray(value)) {
    const items = value.slice(0, limits.maxItems).map(item => sanitizeValue(item, depth + 1, limits));
    if (value.length > limits.maxItems) items.push("[" + (value.length - limits.maxItems) + " more]");
    return items;
  }
  if (typeof value === "object") {
    const out: { [key: string]: SafeValue } = {};
    let count = 0;
    for (const [rawKey, item] of Object.entries(value as Record<string, unknown>)) {
      if (count >= limits.maxKeys) { out["[more]"] = "keys omitted"; break; }
      const key = sanitizeText(rawKey, 60);
      out[key] = isSensitiveKey(rawKey) ? (item === null || item === undefined ? null : REDACTED) : sanitizeValue(item, depth + 1, limits);
      count += 1;
    }
    return out;
  }
  return null;
}

/** A flat, sanitized context object (the shape diagnostic events carry). */
export function sanitizeContext(context: Record<string, unknown> | undefined): Record<string, SafeValue> {
  const value = sanitizeValue(context ?? {});
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

/** Patterns that must never appear in an exported report (used by tests and by the export's final check). */
export const SECRET_SHAPES: RegExp[] = [
  /\bbearer\s+(?!\[redacted\])[^\s"']+/i,
  /\b\d{1,10}~[A-Za-z0-9]{16,}\b/,
  /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/,
];

/** Removes any secret shape left in a finished text (the export's last line of defence); returns the text and how many were removed. */
export function scrubSecretShapes(text: string): { text: string; removed: number } {
  let removed = 0;
  let out = text;
  for (const pattern of SECRET_SHAPES) out = out.replace(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g"), () => { removed += 1; return REDACTED; });
  out = out.replace(HIGH_ENTROPY, run => (mixed(run) ? (removed += 1, REDACTED) : run));
  return { text: out, removed };
}

/** True when text still contains a secret shape (should never happen after sanitizeText). */
export function containsSecretShape(text: string): boolean {
  if (SECRET_SHAPES.some(pattern => pattern.test(text))) return true;
  for (const run of text.match(HIGH_ENTROPY) ?? []) if (mixed(run)) return true;
  return false;
}
