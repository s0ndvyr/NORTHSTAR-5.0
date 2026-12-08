import { BFF_BASE_PATH } from "../src/domain/bff-contract";
import { createCanvasConfigFromEnv, createSimulatedConfig, parseAuthMode, type BffConfig } from "./bff/config";
import { createBffHandler, type BffHandler } from "./bff/handler";

/**
 * Development and preview adapter for the NORTHSTAR BFF (docs/5.0.1/PROVIDER-INTEGRATION-ARCHITECTURE.md section 6).
 * Mounts the host-neutral handler on `vite dev` and `vite preview` ONLY when NORTHSTAR_BFF is set:
 *   NORTHSTAR_BFF=simulated   deterministic simulated provider (no network, not Canvas) — browser journeys use this
 *   NORTHSTAR_BFF=canvas      a real tenant, from NORTHSTAR_CANVAS_* variables; the gate stays closed without the
 *                             NSX-027 authorization record
 * A static production build contains no BFF; the app then reports "no bridge" and makes no provider request. Choosing
 * and configuring a production host is decision D-4 (Phase 5.0.6). Structural types are used so this file needs no
 * Node type definitions.
 */
interface NodeRequest extends AsyncIterable<Uint8Array> { url?: string; method?: string; headers: Record<string, string | string[] | undefined> }
interface NodeResponse { statusCode: number; setHeader(name: string, value: string | string[]): void; end(body?: Uint8Array | string): void }
type Next = (error?: unknown) => void;
interface Middlewares { use(handler: (request: NodeRequest, response: NodeResponse, next: Next) => void): void }
interface DevServer { middlewares: Middlewares; config: { server?: { port?: number }; preview?: { port?: number } } }

const MAX_BODY_BYTES = 16_384;

async function toWebRequest(request: NodeRequest, origin: string): Promise<Request> {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) headers.append(name, item);
  }
  const method = (request.method ?? "GET").toUpperCase();
  let body: Uint8Array | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of request) { size += chunk.byteLength; if (size > MAX_BODY_BYTES) throw new Error("body too large"); chunks.push(chunk); }
    body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  }
  return new Request(new URL(request.url ?? "/", origin), { method, headers, body: body as BodyInit | undefined });
}

async function send(response: NodeResponse, web: Response): Promise<void> {
  response.statusCode = web.status;
  web.headers.forEach((value, name) => { if (name !== "set-cookie") response.setHeader(name, value); });
  const cookies = web.headers.getSetCookie();
  if (cookies.length) response.setHeader("set-cookie", cookies);
  response.end(new Uint8Array(await web.arrayBuffer()));
}

export function northstarBffPlugin(env: Record<string, string | undefined>) {
  const mode = env.NORTHSTAR_BFF;
  let handler: Promise<BffHandler> | null = null;
  const configure = (server: DevServer, port: number) => {
    if (mode !== "simulated" && mode !== "canvas") return;
    const origin = env.NORTHSTAR_PUBLIC_ORIGIN?.replace(/\/+$/, "") || "http://127.0.0.1:" + port;
    handler ??= (mode === "simulated"
      ? createSimulatedConfig({ publicOrigin: origin, authMode: parseAuthMode(env.NORTHSTAR_CANVAS_AUTH), log: event => console.info("[northstar-bff]", JSON.stringify(event)) })
      : createCanvasConfigFromEnv({ ...env, NORTHSTAR_PUBLIC_ORIGIN: origin }, event => console.info("[northstar-bff]", JSON.stringify(event)))
    ).then((config: BffConfig) => {
      console.info("[northstar-bff] " + (config.mode === "simulated" ? "SIMULATED provider (not Canvas)" : "Canvas mode, tenant " + config.tenantOrigin + ", gate " + (config.authorizationRecord ? "open" : "closed (NSX-027)")) + ", " + config.authMode + " authentication at " + origin + BFF_BASE_PATH);
      return createBffHandler(config);
    });
    server.middlewares.use((request, response, next) => {
      if (!request.url?.startsWith(BFF_BASE_PATH + "/")) { next(); return; }
      void (async () => {
        try { await send(response, await (await handler!)(await toWebRequest(request, origin))); }
        catch (error) { console.error("[northstar-bff] request failed:", error instanceof Error ? error.message : "unknown"); response.statusCode = 500; response.setHeader("content-type", "application/json"); response.end(JSON.stringify({ error: { class: "server-error", status: null, retryAfterMs: null, message: "The bridge failed" } })); }
      })();
    });
  };
  return {
    name: "northstar-bff",
    configureServer(server: DevServer) { configure(server, server.config.server?.port ?? 5173); },
    configurePreviewServer(server: DevServer) { configure(server, server.config.preview?.port ?? 4173); },
  };
}
