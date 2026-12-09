import { describe, expect, it } from "vitest";
import { forwardedOrigin, parseDevBackend } from "./dev-backend";

describe("development backend (5.0.5.2): local Worker only", () => {
  it("accepts only a loopback http address with a port", () => {
    expect(parseDevBackend(undefined)).toBeNull();
    expect(parseDevBackend("")).toBeNull();
    expect(parseDevBackend("http://127.0.0.1:8787")?.origin).toBe("http://127.0.0.1:8787");
    expect(parseDevBackend("http://localhost:8787/")?.origin).toBe("http://localhost:8787");
  });
  it("refuses the deployed Worker and every other non-local address, so a preview can never write to production", () => {
    for (const bad of ["https://northstar-505.s0ndvyr.workers.dev", "http://northstar-505.s0ndvyr.workers.dev:80", "http://10.0.0.5:8787", "http://127.0.0.1",
      "https://127.0.0.1:8787", "http://127.0.0.1:8787/api", "http://user:x@127.0.0.1:8787", "http://127.0.0.1.example.com:8787", "not a url"]) {
      expect(() => parseDevBackend(bad), bad).toThrow(/local Worker/);
    }
  });
  it("presents the app's own requests with the Worker's origin and leaves foreign ones to be refused", () => {
    const backend = new URL("http://127.0.0.1:8787");
    expect(forwardedOrigin({ origin: "https://x-5173.app.github.dev", "sec-fetch-site": "same-origin", host: "localhost:5173" }, backend)).toBe("http://127.0.0.1:8787");
    expect(forwardedOrigin({ origin: "http://localhost:5173", host: "localhost:5173" }, backend)).toBe("http://127.0.0.1:8787");
    expect(forwardedOrigin({ origin: "https://evil.example", "sec-fetch-site": "cross-site", host: "localhost:5173" }, backend)).toBe("https://evil.example");
    expect(forwardedOrigin({ origin: "https://evil.example", host: "localhost:5173" }, backend)).toBe("https://evil.example");
    expect(forwardedOrigin({ origin: "http://localhost:5173", "sec-fetch-site": "same-site", host: "localhost:5173" }, backend)).toBe("http://localhost:5173");
    expect(forwardedOrigin({ host: "localhost:5173" }, backend)).toBeUndefined();
  });
});
