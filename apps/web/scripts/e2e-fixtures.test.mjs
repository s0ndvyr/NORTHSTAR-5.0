import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// GitHub run 48549923758 attempt 5 (J68 "socket hang up"): Node-side requests from browser journeys must not reuse pooled
// keep-alive connections. e2e/fixtures.mjs sends them with `Connection: close`; every journey that uses `page.request`
// must take `test` from there.
const dir = new URL("../e2e/", import.meta.url);

describe("browser journeys use the connection-safe fixture for Node-side requests", () => {
  it("every journey that calls page.request imports test from ./fixtures.mjs", () => {
    const files = readdirSync(dir).filter(name => name.endsWith(".pw.mjs"));
    const using = files.filter(name => readFileSync(new URL(name, dir), "utf8").includes("page.request"));
    expect(using.length).toBeGreaterThan(0);
    for (const name of using) {
      const text = readFileSync(new URL(name, dir), "utf8");
      expect(text, name).toMatch(/import \{ test(, expect)? \} from "\.\/fixtures\.mjs";/);
      expect(text, name).not.toMatch(/import \{[^}]*\btest\b[^}]*\} from "@playwright\/test"/);
    }
  });

  it("the fixture adds Connection: close to every page.request method and lets a journey's own header win", () => {
    const text = readFileSync(new URL("fixtures.mjs", dir), "utf8");
    expect(text).toContain('const METHODS = ["fetch", "get", "post", "put", "patch", "delete", "head"]');
    expect(text).toContain('headers: { connection: "close", ...(options.headers ?? {}) }');
  });
});
