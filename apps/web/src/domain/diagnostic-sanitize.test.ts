import { describe, expect, it } from "vitest";
import { REDACTED, REPORT_LIMITS, containsSecretShape, isSensitiveKey, sanitizeContext, sanitizeText, sanitizeValue, scrubSecretShapes } from "./diagnostic-sanitize";

// Synthetic secrets only (no real token anywhere in the repository). Shapes match what each rule must catch.
const CANVAS_TOKEN = "7~" + "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789AbCdEfGhIjKlMnOp";
const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJlLXZhbHVl";
const KEY_B64 = "Zq3Lx9Wm2Pv8Rt5Ny1Ks7Hb4Gd6Fc0Ja3Me9Ux2Vo";

describe("diagnostic sanitizer: text", () => {
  it.each([
    ["Canvas personal token", "token was " + CANVAS_TOKEN + " ok", CANVAS_TOKEN],
    ["bearer authorization", "Authorization: Bearer " + CANVAS_TOKEN, CANVAS_TOKEN],
    ["basic authorization", "Basic dXNlcjpwYXNzd29yZA==", "dXNlcjpwYXNzd29yZA=="],
    ["JWT", "session " + JWT, JWT],
    ["key=value secret", "access_token=abc123secret&x=1", "abc123secret"],
    ["JSON-style secret", '"password": "hunter2-very"', "hunter2-very"],
    ["NORTHSTAR cookie", "cookie northstar_owner=s3ss10nV4lu3", "s3ss10nV4lu3"],
    ["__Host cookie", "__Host-northstar=abcDEF123", "abcDEF123"],
    ["e-mail", "signed in as someone@example.org", "someone@example.org"],
    ["URL query", "GET https://nnps.instructure.com/api/v1/courses?access_token=zzz&per_page=1", "access_token=zzz"],
    ["high-entropy key", "key material " + KEY_B64, KEY_B64],
  ])("removes a %s", (_label, input, secret) => {
    const out = sanitizeText(input);
    expect(out).not.toContain(secret);
    expect(containsSecretShape(out)).toBe(false);
  });

  it("keeps what diagnostics need: statuses, lowercase hex ids, trace ids, hosts and paths", () => {
    const sha = "953484d0f6c1a2b3c4d5e6f7a8b9c0d1e2f3a4b5";
    const text = "status 403 code: 403 commit " + sha + " trace abcd1234efgh5678 ray 8f1e2d3c4b5a6978-IAD host nnps.instructure.com path /api/v1/users/self/profile";
    expect(sanitizeText(text)).toBe(text);
  });

  it("is idempotent: sanitizing an already-sanitized text changes nothing (no stacked brackets)", () => {
    const raw = "upstream said Bearer nsTEST9xQ2mP7vK4rL8sW3zY6bN1cD5fG0hJ token=abc123 at https://school.example/x?access_token=zzz northstar_session=v1.abc; Basic dXNlcjpwYXNz";
    const once = sanitizeText(raw);
    expect(once).not.toContain("nsTEST9x");
    expect(sanitizeText(once)).toBe(once);
    expect(sanitizeText(sanitizeText(once))).toBe(once);
    expect(once).not.toMatch(/\]\]/);
  });

  it("removes control characters and bounds length", () => {
    expect(sanitizeText("a\u0000b\u001bc")).toBe("a b c");
    expect(sanitizeText("x".repeat(900)).length).toBe(500);
  });
});

describe("diagnostic sanitizer: structures", () => {
  it("drops the value of every sensitive key, at any depth, whatever it contains", () => {
    const out = sanitizeValue({ a: { b: { token: "harmless-looking", Authorization: "x", cookie: "y", passphrase: "z", envelope: "nscred1.abc", body: "<html>", apiKey: "k" } } }) as Record<string, any>;
    for (const key of ["token", "Authorization", "cookie", "passphrase", "envelope", "body", "apiKey"]) expect(out.a.b[key]).toBe(REDACTED);
  });

  it("keeps state-only fields that merely look sensitive", () => {
    for (const key of ["credentialState", "keyGeneration", "previousKey", "authMode", "tokenFieldCleared"]) expect(isSensitiveKey(key)).toBe(false);
    for (const key of ["token", "accessToken", "client_secret", "sessionId", "privateKey", "key", "signature"]) expect(isSensitiveKey(key)).toBe(true);
    expect(sanitizeContext({ credentialState: "active", keyGeneration: 1 })).toEqual({ credentialState: "active", keyGeneration: 1 });
  });

  it("sanitizes secrets hidden in values, arrays and error messages", () => {
    const out = JSON.stringify(sanitizeValue({ list: ["ok", "Bearer " + CANVAS_TOKEN], error: new Error("failed with " + CANVAS_TOKEN), nested: { note: "url https://x.test/a?token=" + CANVAS_TOKEN } }));
    expect(out).not.toContain(CANVAS_TOKEN);
    expect(out).toContain('"name":"Error"');
  });

  it("bounds depth, keys and items; report limits allow long lists", () => {
    const deep = { a: { b: { c: { d: { e: 1 } } } } };
    expect(JSON.stringify(sanitizeValue(deep))).toContain("[depth limit]");
    const many = Array.from({ length: 60 }, (_, index) => index);
    expect((sanitizeValue(many) as unknown[]).length).toBe(26);
    expect((sanitizeValue(many, 0, REPORT_LIMITS) as unknown[]).length).toBe(60);
    const wide = Object.fromEntries(Array.from({ length: 50 }, (_, index) => ["k" + index, index]));
    expect(Object.keys(sanitizeValue(wide) as object)).toHaveLength(41);
  });

  it("turns non-JSON values into safe ones", () => {
    expect(sanitizeValue(undefined)).toBeNull();
    expect(sanitizeValue(Number.NaN)).toBeNull();
    expect(sanitizeValue(() => 1)).toBeNull();
    expect(sanitizeValue(10n)).toBe("10");
    expect(sanitizeValue(new Date("2026-12-10T00:00:00Z"))).toBe("2026-12-10T00:00:00.000Z");
  });

  it("the final scrub removes any secret shape left in a finished text and counts it", () => {
    const { text, removed } = scrubSecretShapes("a " + CANVAS_TOKEN + " b bearer " + "x".repeat(10) + " c " + JWT);
    expect(removed).toBe(3);
    expect(containsSecretShape(text)).toBe(false);
    expect(scrubSecretShapes("nothing to see 403").removed).toBe(0);
  });
});
