import { describe, expect, it } from "vitest";
import { auditCspDirectives, injectCspMeta, northstarCspDirectives, serializeCsp } from "./content-security-policy";

describe("Content-Security-Policy builder (NSX-025)", () => {
  it("produces the assessed policy with no inline or eval script and no wildcards", () => {
    const policy = serializeCsp(northstarCspDirectives());
    expect(policy).toBe("default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'");
    expect(auditCspDirectives(northstarCspDirectives())).toEqual([]);
  });

  it("drops both Google origins once fonts are self-hosted", () => {
    const policy = serializeCsp(northstarCspDirectives({ selfHostedFonts: true }));
    expect(policy).not.toContain("googleapis");
    expect(policy).not.toContain("gstatic");
  });

  it("refuses unsafe or ineffective policies", () => {
    const base = northstarCspDirectives();
    expect(() => serializeCsp({ ...base, "script-src": ["'self'", "'unsafe-inline'"] })).toThrow();
    expect(() => serializeCsp({ ...base, "connect-src": ["*"] })).toThrow();
    expect(() => serializeCsp({ ...base, "img-src": ["https:"] })).toThrow();
    expect(() => serializeCsp({ ...base, "object-src": ["'self'"] })).toThrow();
    expect(() => serializeCsp({ ...base, "frame-ancestors": ["'none'"] })).toThrow();
    expect(() => serializeCsp({ ...base, "style-src": ["'self'; script-src *"] })).toThrow();
  });

  it("injects the meta tag first in <head>, escapes it, and is idempotent", () => {
    const html = '<!doctype html><html><head><meta charset="UTF-8" /><script src="/a.js"></script></head></html>';
    const once = injectCspMeta(html, "default-src 'none'");
    expect(once.indexOf("Content-Security-Policy")).toBeLessThan(once.indexOf('charset="UTF-8"'));
    expect(injectCspMeta(once, "default-src 'none'")).toBe(once);
    expect(injectCspMeta(html, 'a "b"')).toContain("content=\"a &quot;b&quot;\"");
    expect(() => injectCspMeta("<html></html>", "x")).toThrow();
  });
});
