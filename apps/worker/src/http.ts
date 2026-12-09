import { BFF_HEADER } from "../../web/src/domain/bff-contract";

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

/** Error shape shared with the BFF (`{ error: { class, status, retryAfterMs, message } }`). */
export function failure(errorClass: string, status: number, message: string, retryAfterSeconds: number | null = null): Response {
  return json({ error: { class: errorClass, status: null, retryAfterMs: retryAfterSeconds === null ? null : retryAfterSeconds * 1000, message } }, status,
    retryAfterSeconds === null ? {} : { "retry-after": String(retryAfterSeconds) });
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=") || null;
  }
  return null;
}

/** The app's own requests: the custom header (cross-site pages cannot send it without a preflight, never granted) and, when the browser sends them, same-origin signals. */
export function trustedAppRequest(request: Request, publicOrigin: string): boolean {
  if (request.headers.get(BFF_HEADER) !== "1") return false;
  const origin = request.headers.get("origin");
  if (origin && origin !== publicOrigin) return false;
  const site = request.headers.get("sec-fetch-site");
  return !site || site === "same-origin";
}

/** Security headers for every response, including the app's static files. */
export function withSecurityHeaders(response: Response, https: boolean): Response {
  const result = new Response(response.body, response);
  const headers = result.headers;
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "no-referrer");
  headers.set("cross-origin-opener-policy", "same-origin");
  headers.set("permissions-policy", "camera=(), geolocation=(), payment=(), usb=()");
  // Restricts framing, plugins and <base> only; the application's own script/style policy is unchanged.
  headers.append("content-security-policy", "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
  if (https) headers.set("strict-transport-security", "max-age=31536000");
  return result;
}
