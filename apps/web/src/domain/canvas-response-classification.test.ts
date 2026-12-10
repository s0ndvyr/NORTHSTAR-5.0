import { describe, expect, it } from "vitest";
import { classifyCanvasResponse, parseCanvasDiagnosis } from "./canvas-response-classification";

const h = (headers: Record<string, string>) => new Headers(headers);
const canvasJson = { "content-type": "application/json; charset=utf-8", "x-request-context-id": "abc", "x-canvas-meta": "q=1" };

describe("Canvas response classification (5.0.5.7)", () => {
  it("a 2xx JSON answer is ok, a 3xx is a redirect", () => {
    expect(classifyCanvasResponse(200, h(canvasJson), "[]").classification).toBe("ok");
    expect(classifyCanvasResponse(302, h({ location: "https://x" }), "").classification).toBe("redirect");
  });

  it("separates Canvas's own refusals from everything else that answers 403", () => {
    expect(classifyCanvasResponse(403, h(canvasJson), '{"status":"unauthorized","errors":[{"message":"user not authorized to perform that action"}]}')).toMatchObject({ classification: "canvas-permission", evidence: { canvasError: "user-not-authorized", contentType: "json" } });
    expect(classifyCanvasResponse(403, h(canvasJson), '{"errors":[{"message":"Invalid access token."}]}')).toMatchObject({ classification: "canvas-authentication", evidence: { canvasError: "invalid-access-token" } });
    const block = classifyCanvasResponse(403, h({ "content-type": "text/html", server: "cloudflare", "cf-ray": "8f1e2d3c4b5a6978-IAD" }), "<html><title>Attention Required! | Cloudflare</title></html>");
    expect(block).toMatchObject({ classification: "upstream-html-block", evidence: { edge: "cloudflare", ray: "8f1e2d3c4b5a6978-IAD", pageTitle: "Attention Required! | Cloudflare", canvasHeaders: false } });
    expect(classifyCanvasResponse(403, h({ "content-type": "text/html", "cf-mitigated": "challenge", server: "cloudflare" }), "").classification).toBe("proxy-security-block");
    expect(classifyCanvasResponse(403, h({ "content-type": "text/plain" }), "denied").classification).toBe("unknown");
  });

  it("401 is a rejected credential; 429 and Canvas's rate-limit 403 are throttling", () => {
    expect(classifyCanvasResponse(401, h(canvasJson), '{"errors":[{"message":"Invalid access token."}]}').classification).toBe("credential-rejected");
    expect(classifyCanvasResponse(429, h({}), "").classification).toBe("throttled");
    expect(classifyCanvasResponse(403, h(canvasJson), "403 Forbidden (Rate Limit Exceeded)").classification).toBe("throttled");
  });

  it("404 and server errors; an edge's own 5xx is attributed to the edge", () => {
    expect(classifyCanvasResponse(404, h(canvasJson), "{}").classification).toBe("not-found");
    expect(classifyCanvasResponse(502, h(canvasJson), "{}").classification).toBe("canvas-server-error");
    expect(classifyCanvasResponse(503, h({ "content-type": "text/html", server: "cloudflare" }), "<html></html>").classification).toBe("proxy-security-block");
  });

  it("5.0.5.7: a 404 for a course area Canvas turned off is recorded as such (Pages disabled), without the message text", () => {
    const disabled = classifyCanvasResponse(404, h(canvasJson), JSON.stringify({ message: "That page has been disabled for this course" }));
    expect(disabled.classification).toBe("not-found");
    expect(disabled.evidence.canvasError).toBe("feature-disabled");
    expect(JSON.stringify(disabled)).not.toContain("That page");
    expect(classifyCanvasResponse(404, h(canvasJson), JSON.stringify({ errors: [{ message: "The specified resource does not exist." }] })).evidence.canvasError).toBe("other");
    // A 403 that says "user not authorized" is still a permission refusal, not a disabled area.
    expect(classifyCanvasResponse(403, h(canvasJson), JSON.stringify({ status: "unauthorized", errors: [{ message: "user not authorized to perform that action" }] })).classification).toBe("canvas-permission");
  });

  it("never keeps the body: only bounded, sanitized evidence fields", () => {
    const secret = "7~" + "Zz9".repeat(20);
    const result = classifyCanvasResponse(403, h({ "content-type": "text/html" }), "<html><title>Blocked " + secret + "</title><body>" + secret + "</body></html>");
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it("parses only well-formed diagnoses", () => {
    const stage = { stage: "validate", resource: "profile", method: "GET", status: 403, classification: "upstream-html-block", durationMs: 12, evidence: null, userAgentSent: "browser" };
    expect(parseCanvasDiagnosis({ trace: "abcd1234efgh5678", stages: [stage] })?.stages).toHaveLength(1);
    for (const bad of [null, "x", { trace: "BAD TRACE", stages: [] }, { trace: "abcd1234efgh5678", stages: [{ ...stage, method: "POST" }] }, { trace: "abcd1234efgh5678", stages: [{ ...stage, classification: "made-up" }] }])
      expect(parseCanvasDiagnosis(bad)).toBeNull();
  });
});
