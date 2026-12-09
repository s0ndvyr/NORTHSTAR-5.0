/**
 * The complete, closed vocabulary of provider reads (NS-CAN-001, NS-CAN-005, NS-SEC-003). Shared by the browser client
 * and the server-side BFF: the browser names a resource and its validated parameters; only the BFF knows (and builds)
 * the Canvas path. Every entry is a read-only GET. There is no write, submission, upload, quiz or discussion entry,
 * and the BFF refuses anything not listed here (server/bff/canvas-allowlist.ts).
 */
export type ProviderResource =
  | "profile"
  | "courses"
  | "enrollments"
  | "assignment-groups"
  | "assignments"
  | "submissions"
  | "modules"
  | "module-items"
  | "pages"
  | "page-body"
  | "files"
  | "calendar-events";

export const PROVIDER_RESOURCES: readonly ProviderResource[] = [
  "profile", "courses", "enrollments", "assignment-groups", "assignments", "submissions", "modules", "module-items", "pages", "page-body", "files", "calendar-events",
];

export interface ProviderReadParams {
  course?: string;
  module?: string;
  page?: string;
  /** course external IDs for calendar reads (at most CALENDAR_CONTEXTS_PER_READ). */
  contexts?: string[];
  startDate?: string;
  endDate?: string;
}

export interface ProviderReadRequest { resource: ProviderResource; params: ProviderReadParams }

export const CALENDAR_CONTEXTS_PER_READ = 10;
const PROVIDER_ID = /^[0-9]{1,20}$/;
const PAGE_SLUG = /^[a-z0-9][a-z0-9_.~-]{0,199}$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export const RESOURCE_PARAMS: Record<ProviderResource, Array<keyof ProviderReadParams>> = {
  profile: [], courses: [], enrollments: [],
  "assignment-groups": ["course"], assignments: ["course"], submissions: ["course"], modules: ["course"], pages: ["course"], files: ["course"],
  "module-items": ["course", "module"], "page-body": ["course", "page"],
  "calendar-events": ["contexts", "startDate", "endDate"],
};

/** Validates a read request (both sides call this). Returns a reason when the request is not exactly allowed. */
export function validateReadRequest(request: { resource: unknown; params?: Record<string, unknown> }): { ok: true; value: ProviderReadRequest } | { ok: false; reason: string } {
  if (typeof request.resource !== "string" || !PROVIDER_RESOURCES.includes(request.resource as ProviderResource)) return { ok: false, reason: "unknown resource" };
  const resource = request.resource as ProviderResource;
  const required = RESOURCE_PARAMS[resource];
  const params = request.params ?? {};
  for (const key of Object.keys(params)) if (params[key] !== undefined && !required.includes(key as keyof ProviderReadParams)) return { ok: false, reason: "unexpected parameter " + key };
  const value: ProviderReadParams = {};
  for (const key of required) {
    const raw = params[key];
    if (key === "course" || key === "module") {
      if (typeof raw !== "string" || !PROVIDER_ID.test(raw)) return { ok: false, reason: "invalid " + key };
      value[key] = raw;
    } else if (key === "page") {
      if (typeof raw !== "string" || !PAGE_SLUG.test(raw)) return { ok: false, reason: "invalid page" };
      value.page = raw;
    } else if (key === "contexts") {
      if (!Array.isArray(raw) || raw.length < 1 || raw.length > CALENDAR_CONTEXTS_PER_READ || !raw.every(item => typeof item === "string" && PROVIDER_ID.test(item))) return { ok: false, reason: "invalid contexts" };
      value.contexts = [...raw] as string[];
    } else {
      if (typeof raw !== "string" || !DATE_ONLY.test(raw) || !Number.isFinite(Date.parse(raw))) return { ok: false, reason: "invalid " + key };
      value[key] = raw;
    }
  }
  return { ok: true, value: { resource, params: value } };
}

/** Scope key: one checkpoint per provider + tenant + resource + scope (contract 14.2). */
export function scopeKeyOf(request: ProviderReadRequest): string {
  const p = request.params;
  const parts: string[] = [request.resource];
  if (p.course) parts.push("course:" + p.course);
  if (p.module) parts.push("module:" + p.module);
  if (p.page) parts.push("page:" + p.page);
  if (p.contexts) parts.push("contexts:" + p.contexts.join(","));
  return parts.join("/");
}
