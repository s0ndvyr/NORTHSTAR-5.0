/**
 * Development backend (5.0.5.2). `npm run dev:server` runs the northstar-505 Worker in the LOCAL Cloudflare runtime
 * (apps/worker/scripts/dev-server.sh: its own local D1 database, never the deployed one) and starts `vite` with
 * NORTHSTAR_DEV_BACKEND set to it. Vite then forwards only the NORTHSTAR API path to that Worker, so the app is
 * same-origin in development exactly as on the deployed Worker, and the same code paths run in both.
 *
 * Isolation: only a loopback http address is accepted. A development server or Codespaces preview can therefore never
 * send a request to the deployed (production) Worker; the production Worker also refuses foreign origins and sends no
 * CORS headers. Structural types only, so this file needs no Node type definitions.
 */
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function parseDevBackend(value: string | undefined): URL | null {
  if (value === undefined || value.trim() === "") return null;
  let url: URL | null = null;
  try { url = new URL(value.trim()); } catch { url = null; }
  if (!url || url.protocol !== "http:" || !LOOPBACK.has(url.hostname) || !url.port || url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
    throw new Error("NORTHSTAR_DEV_BACKEND must be the local Worker, for example http://127.0.0.1:8787 (refused: " + JSON.stringify(value) + "). A development server never talks to the deployed NORTHSTAR server.");
  }
  return url;
}

type HeaderValue = string | string[] | undefined;
const first = (value: HeaderValue) => (Array.isArray(value) ? value[0] : value);

/**
 * The Origin header to forward to the local Worker. The Worker accepts only its configured origin (its own loopback
 * address in development). A request the browser itself marks as same-origin (Sec-Fetch-Site), or one whose Origin
 * matches the Host it was sent to, comes from the app served by this Vite server, so its Origin is presented as the
 * Worker's. Anything else keeps its Origin and the Worker refuses it, exactly as in production. undefined: no Origin.
 */
export function forwardedOrigin(headers: Record<string, HeaderValue>, backend: URL): string | undefined {
  const origin = first(headers["origin"]);
  if (!origin) return undefined;
  const site = first(headers["sec-fetch-site"]);
  let originHost: string | null = null;
  try { originHost = new URL(origin).host; } catch { originHost = null; }
  const sameOrigin = site === "same-origin" || (site === undefined && originHost !== null && originHost === first(headers["host"]));
  return sameOrigin ? backend.origin : origin;
}
