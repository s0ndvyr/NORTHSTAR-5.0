import { sanitizeText } from "./diagnostic-sanitize";

/**
 * NORTHSTAR 5.0.5.7: how a Canvas answer is classified, from evidence only (docs/5.0.5.7/ARCHITECTURE-5.0.5.7.md §5).
 * A 403 is called a Canvas permission refusal only when Canvas itself said so (Canvas JSON error); an HTML page or a
 * response carrying an edge service's markers without Canvas's own headers is an upstream block, not a permission issue.
 */
export const CANVAS_CLASSIFICATIONS = [
  "ok", "credential-rejected", "canvas-authentication", "canvas-permission", "upstream-html-block", "proxy-security-block",
  "throttled", "redirect", "not-found", "canvas-server-error", "unexpected-content", "timeout", "network", "unknown",
] as const;
export type CanvasClassification = (typeof CANVAS_CLASSIFICATIONS)[number];

export const CANVAS_CLASSIFICATION_LABELS: Record<CanvasClassification, string> = {
  ok: "Accepted by Canvas",
  "credential-rejected": "Credential rejected (401)",
  "canvas-authentication": "Canvas authentication refusal",
  "canvas-permission": "Authenticated, but Canvas does not permit this resource",
  "upstream-html-block": "Blocked before Canvas (HTML block page)",
  "proxy-security-block": "Blocked by a network security service",
  throttled: "Rate limited",
  redirect: "Redirect (not followed)",
  "not-found": "Not found",
  "canvas-server-error": "Canvas server error",
  "unexpected-content": "Unexpected response content",
  timeout: "Timed out",
  network: "Network failure",
  unknown: "Unclassified response",
};

export type ContentFamily = "json" | "html" | "text" | "other" | "none";
export type EdgeVendor = "cloudflare" | "cloudfront" | "akamai" | "incapsula" | "other" | "none";

/** Safe facts about one Canvas response. Never a header value that could identify or authenticate the owner. */
export interface CanvasResponseEvidence {
  status: number;
  contentType: ContentFamily;
  /** The media type alone (e.g. "text/html"), never parameters. */
  mediaType: string | null;
  edge: EdgeVendor;
  /** Cloudflare's ray id, if any (an opaque request id the school's IT or Instructure can look up). */
  ray: string | null;
  /** Value of cf-mitigated (e.g. "challenge"), if any. */
  mitigated: string | null;
  /** Canvas's own application headers were present (x-request-context-id / x-canvas-meta / x-rate-limit-remaining). */
  canvasHeaders: boolean;
  wwwAuthenticate: boolean;
  /** Fixed-vocabulary key of a Canvas JSON error message, or "other" / null. */
  /** "feature-disabled": Canvas said the course area is turned off for this course (5.0.5.7; e.g. Pages disabled → 404). */
  canvasError: "invalid-access-token" | "user-not-authorized" | "rate-limit-exceeded" | "feature-disabled" | "other" | null;
  /** Sanitized HTML <title> of a non-success HTML page (at most 80 characters), or null. */
  pageTitle: string | null;
}

export interface CanvasResponseClassification { classification: CanvasClassification; evidence: CanvasResponseEvidence }

type HeaderSource = { get(name: string): string | null };

const familyOf = (mediaType: string | null, body: string): ContentFamily => {
  if (mediaType) {
    if (/json/.test(mediaType)) return "json";
    if (/html/.test(mediaType)) return "html";
    if (/^text\//.test(mediaType)) return "text";
    return "other";
  }
  const start = body.trimStart().slice(0, 15).toLowerCase();
  if (start.startsWith("{") || start.startsWith("[") || start.startsWith("while(1);")) return "json";
  if (start.startsWith("<!doctype html") || start.startsWith("<html") || start.startsWith("<head") || start.startsWith("<")) return "html";
  return body.length ? "text" : "none";
};

function edgeOf(headers: HeaderSource): EdgeVendor {
  const server = (headers.get("server") ?? "").toLowerCase();
  if (headers.get("cf-ray") || headers.get("cf-mitigated") || server.includes("cloudflare")) return "cloudflare";
  if (headers.get("x-amz-cf-id") || server.includes("cloudfront")) return "cloudfront";
  if (server.includes("akamai") || headers.get("x-akamai-transformed")) return "akamai";
  if (headers.get("x-iinfo") || headers.get("x-cdn")?.toLowerCase().includes("incapsula")) return "incapsula";
  if (headers.get("via") || headers.get("x-cache")) return "other";
  return "none";
}

function canvasErrorOf(body: string): CanvasResponseEvidence["canvasError"] {
  let parsed: unknown;
  try { parsed = JSON.parse(body.replace(/^while\(1\);/, "")); } catch { return null; }
  if (typeof parsed !== "object" || parsed === null) return null;
  const record = parsed as { errors?: unknown; status?: unknown; message?: unknown };
  const messages: string[] = [];
  if (Array.isArray(record.errors)) for (const item of record.errors) if (item && typeof (item as { message?: unknown }).message === "string") messages.push((item as { message: string }).message);
  if (typeof record.message === "string") messages.push(record.message);
  if (typeof record.status === "string") messages.push(record.status);
  if (!messages.length && !("errors" in record)) return null;
  const text = messages.join(" ").toLowerCase();
  if (/rate limit exceeded/.test(text)) return "rate-limit-exceeded";
  if (/invalid access token|unauthenticated|user authorization required|expired|revoked/.test(text)) return "invalid-access-token";
  if (/disabled for this course|has been disabled|tab is disabled/.test(text)) return "feature-disabled";
  if (/not authorized|unauthorized|insufficient|forbidden/.test(text)) return "user-not-authorized";
  return "other";
}

function titleOf(body: string): string | null {
  const match = /<title[^>]*>([\s\S]{0,300}?)<\/title>/i.exec(body);
  if (!match) return null;
  const title = match[1].replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
  return title ? sanitizeText(title, 80).replace(/[^\w .,:|!?()'/-]/g, "") || null : null;
}

/**
 * Classifies one Canvas answer. `bodySample` is at most a few KiB read only for classification (never stored). It is
 * ignored for successful responses except to tell JSON from other content.
 */
export function classifyCanvasResponse(status: number, headers: HeaderSource, bodySample: string): CanvasResponseClassification {
  const rawType = headers.get("content-type");
  const mediaType = rawType ? rawType.split(";")[0].trim().toLowerCase().replace(/[^a-z0-9.+/-]/g, "").slice(0, 60) || null : null;
  const contentType = familyOf(mediaType, bodySample);
  const ray = (headers.get("cf-ray") ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 40) || null;
  const mitigated = (headers.get("cf-mitigated") ?? "").replace(/[^a-z-]/gi, "").slice(0, 30).toLowerCase() || null;
  const canvasHeaders = Boolean(headers.get("x-request-context-id") || headers.get("x-canvas-meta") || headers.get("x-rate-limit-remaining") || headers.get("x-request-cost"));
  const evidence: CanvasResponseEvidence = {
    status, contentType, mediaType, edge: edgeOf(headers), ray, mitigated, canvasHeaders,
    wwwAuthenticate: headers.get("www-authenticate") !== null,
    canvasError: contentType === "json" || (contentType === "none" ? false : bodySample.trimStart().startsWith("{")) ? canvasErrorOf(bodySample) : null,
    pageTitle: status >= 300 && contentType === "html" ? titleOf(bodySample) : null,
  };
  const result = (classification: CanvasClassification): CanvasResponseClassification => ({ classification, evidence });

  if (status >= 200 && status < 300) return result(contentType === "json" ? "ok" : "unexpected-content");
  if (status >= 300 && status < 400) return result("redirect");
  if (status === 429 || evidence.canvasError === "rate-limit-exceeded" || /rate limit exceeded/i.test(bodySample)) return result("throttled");
  if (status === 401) return result("credential-rejected");
  if (status === 403) {
    if (evidence.canvasError === "invalid-access-token") return result("canvas-authentication");
    if (evidence.canvasError === "user-not-authorized") return result("canvas-permission");
    // An explicit security-service verdict (Cloudflare challenge or block) is the most specific evidence.
    if (mitigated) return result("proxy-security-block");
    if (contentType === "html" && !evidence.canvasHeaders) return result("upstream-html-block");
    if (!evidence.canvasHeaders && evidence.edge !== "none" && contentType !== "json") return result("proxy-security-block");
    return result("unknown");
  }
  if (status === 404) return result("not-found");
  if (status >= 500) return result(contentType === "html" && !evidence.canvasHeaders && evidence.edge !== "none" ? "proxy-security-block" : "canvas-server-error");
  return result("unknown");
}

/** One step of a Canvas request trace, as the Worker reports it to the owner (no token, no body, no URL query). */
export interface CanvasTraceStage {
  stage: "validate" | "read";
  resource: string;
  method: "GET";
  status: number | null;
  classification: CanvasClassification;
  durationMs: number;
  evidence: CanvasResponseEvidence | null;
  userAgentSent: "browser" | "fallback";
}

/** What the Worker returns to the browser about a Canvas attempt: the trace id and its stages. */
export interface CanvasDiagnosis { trace: string; stages: CanvasTraceStage[] }

const STAGES = new Set(["validate", "read"]);
const FAMILIES = new Set(["json", "html", "text", "other", "none"]);
const EDGES = new Set(["cloudflare", "cloudfront", "akamai", "incapsula", "other", "none"]);
const ERRORS = new Set(["invalid-access-token", "user-not-authorized", "rate-limit-exceeded", "feature-disabled", "other"]);

const safeShort = (value: unknown, max: number, pattern: RegExp): string | null => (typeof value === "string" && value.length <= max && pattern.test(value) ? value : null);

/** Strict parser for a diagnosis received from the server (the client never trusts its shape). */
export function parseCanvasDiagnosis(value: unknown): CanvasDiagnosis | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as { trace?: unknown; stages?: unknown };
  if (typeof raw.trace !== "string" || !/^[a-z0-9]{8,32}$/.test(raw.trace) || !Array.isArray(raw.stages) || raw.stages.length > 12) return null;
  const stages: CanvasTraceStage[] = [];
  for (const item of raw.stages) {
    if (typeof item !== "object" || item === null) return null;
    const stage = item as Record<string, unknown>;
    if (!STAGES.has(stage.stage as string) || !CANVAS_CLASSIFICATIONS.includes(stage.classification as CanvasClassification)) return null;
    // NORTHSTAR only ever reads Canvas: a stage that claims any other method is not a NORTHSTAR diagnosis.
    if (stage.method !== undefined && stage.method !== "GET") return null;
    const resource = safeShort(stage.resource, 40, /^[a-z-]+$/);
    if (!resource) return null;
    let evidence: CanvasResponseEvidence | null = null;
    const e = stage.evidence as Record<string, unknown> | null | undefined;
    if (e && typeof e === "object") {
      if (typeof e.status !== "number" || !FAMILIES.has(e.contentType as string) || !EDGES.has(e.edge as string)) return null;
      evidence = {
        status: e.status, contentType: e.contentType as ContentFamily, mediaType: safeShort(e.mediaType, 60, /^[a-z0-9.+/-]+$/),
        edge: e.edge as EdgeVendor, ray: safeShort(e.ray, 40, /^[A-Za-z0-9-]+$/), mitigated: safeShort(e.mitigated, 30, /^[a-z-]+$/),
        canvasHeaders: e.canvasHeaders === true, wwwAuthenticate: e.wwwAuthenticate === true,
        canvasError: ERRORS.has(e.canvasError as string) ? e.canvasError as CanvasResponseEvidence["canvasError"] : null,
        pageTitle: typeof e.pageTitle === "string" ? sanitizeText(e.pageTitle, 80) : null,
      };
    }
    stages.push({
      stage: stage.stage as CanvasTraceStage["stage"], resource, method: "GET",
      status: typeof stage.status === "number" ? stage.status : null,
      classification: stage.classification as CanvasClassification,
      durationMs: typeof stage.durationMs === "number" && Number.isFinite(stage.durationMs) ? Math.max(0, Math.round(stage.durationMs)) : 0,
      evidence, userAgentSent: stage.userAgentSent === "browser" ? "browser" : "fallback",
    });
  }
  return { trace: raw.trace, stages };
}
