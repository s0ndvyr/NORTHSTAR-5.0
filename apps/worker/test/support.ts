import { createTestHarness, type TestHarness } from "wrangler";
import { fileURLToPath } from "node:url";
import { hashPassphrase } from "../scripts/hash-passphrase.mjs";

/**
 * Local qualification harness: the real Worker (wrangler.jsonc, src/index.ts, apps/web/dist) in the local Cloudflare
 * runtime (workerd) with a local D1 database and the real migrations. No Cloudflare account, no network, no deployment.
 */
export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const PASSPHRASE = "correct horse battery staple 505";
export const BFF_SECRET = Buffer.alloc(32, 9).toString("base64url");
export const APP = { "x-northstar-bff": "1" };

/** Local runs answer on the harness's own address, never the deployed public origin committed in wrangler.jsonc. */
// Every test Worker starts from Stage A (Canvas off), whatever wrangler.jsonc commits (Stage D since 5.0.5.4), and a test
// opts into the mode it checks. The committed configuration itself is tested in worker.test.ts and deployment.test.ts.
const LOCAL_VARS = { NORTHSTAR_PUBLIC_ORIGIN: "", NORTHSTAR_BFF_MODE: "off", NORTHSTAR_CANVAS_ORIGIN: "", NORTHSTAR_CANVAS_CLIENT_ID: "", NORTHSTAR_CANVAS_RESOURCES: "",
  NORTHSTAR_CANVAS_AUTHORIZATION_RECORD: "", NORTHSTAR_CANVAS_AUTH: "", NORTHSTAR_CREDENTIAL_KEY_GENERATION: "" };

export interface Started { server: TestHarness; origin: string; db(): Promise<D1Database> }

export async function startWorker(options: { vars?: Record<string, string>; secrets?: Record<string, string> } = {}): Promise<Started> {
  const secrets = { NORTHSTAR_OWNER_PASSPHRASE_HASH: await hashPassphrase(PASSPHRASE), NORTHSTAR_BFF_SECRET: BFF_SECRET, ...options.secrets };
  for (const [key, value] of Object.entries(secrets)) if (value === "") delete (secrets as Record<string, string>)[key];
  const server = createTestHarness({ root: ROOT, workers: [{ configPath: "./wrangler.jsonc", vars: { ...LOCAL_VARS, ...options.vars }, secrets }] });
  const { url } = await server.listen();
  await server.getWorker().applyD1Migrations("DB");
  const db = async () => ((await server.getWorker().getEnv()) as { DB: D1Database }).DB;
  return { server, origin: url.origin, db };
}

/** A browser-like cookie jar over the harness (cookies are path-scoped as the browser would scope them). */
export function browser(started: Started) {
  const jar = new Map<string, { value: string; path: string }>();
  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    const pathname = new URL(path, started.origin).pathname;
    const cookies = [...jar].filter(([, cookie]) => pathname.startsWith(cookie.path)).map(([name, cookie]) => name + "=" + cookie.value);
    if (cookies.length) headers.set("cookie", cookies.join("; "));
    const response = await started.server.fetch(path, { ...init, headers, redirect: "manual" });
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(";").map(part => part.trim());
      const [name, value] = pair.split("=");
      const path = attributes.find(attribute => attribute.startsWith("Path="))?.slice(5) ?? "/";
      if (!value || /Max-Age=0/.test(line)) jar.delete(name); else jar.set(name, { value, path });
    }
    return response;
  }
  return {
    request,
    cookie: (name: string) => jar.get(name)?.value ?? null,
    login: (passphrase = PASSPHRASE, headers: Record<string, string> = APP) =>
      request("/api/northstar/v1/owner/login", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ passphrase }) }),
  };
}
