import type { ProviderReadRequest, ProviderResource } from "../../src/domain/canvas-resources";

/**
 * Exact Canvas endpoint allowlist (NS-CAN-005, NS-SEC-003; CANVAS-CAPABILITY-AND-AUTHORITY-MATRIX.md sections 2-3).
 * Every entry is an explicitly approved GET. The BFF builds the URL itself from validated parameters; it never forwards
 * a browser-supplied path, so it cannot become a generic proxy. There is no POST/PUT/PATCH/DELETE API entry.
 * (The only non-GET calls the BFF makes are the OAuth token exchange/refresh/revocation in oauth.ts.)
 */
interface Endpoint {
  /** Path template; :course / :module / :page are substituted with validated values. */
  path: string;
  query: Array<[string, string]>;
  /** Developer-key scope (url:<VERB>|<path>) to request for least-privilege tokens. */
  scope: string;
  /** Documentation section the contract was taken from (dated in the capability matrix). */
  doc: string;
}

export const CANVAS_ENDPOINTS: Record<ProviderResource, Endpoint> = {
  profile: { path: "/api/v1/users/self/profile", query: [], scope: "url:GET|/api/v1/users/:user_id/profile", doc: "Users: Get user profile" },
  courses: { path: "/api/v1/courses", query: [["include[]", "term"], ["include[]", "teachers"], ["state[]", "available"], ["state[]", "completed"], ["per_page", "50"]], scope: "url:GET|/api/v1/courses", doc: "Courses: List your courses" },
  enrollments: { path: "/api/v1/users/self/enrollments", query: [["state[]", "active"], ["state[]", "completed"], ["per_page", "50"]], scope: "url:GET|/api/v1/users/:user_id/enrollments", doc: "Enrollments: List enrollments (own)" },
  "assignment-groups": { path: "/api/v1/courses/:course/assignment_groups", query: [["per_page", "50"]], scope: "url:GET|/api/v1/courses/:course_id/assignment_groups", doc: "Assignment Groups: List assignment groups" },
  assignments: { path: "/api/v1/courses/:course/assignments", query: [["order_by", "due_at"], ["per_page", "50"]], scope: "url:GET|/api/v1/courses/:course_id/assignments", doc: "Assignments: List assignments" },
  submissions: { path: "/api/v1/courses/:course/students/submissions", query: [["student_ids[]", "self"], ["include[]", "submission_comments"], ["include[]", "rubric_assessment"], ["per_page", "50"]], scope: "url:GET|/api/v1/courses/:course_id/students/submissions", doc: "Submissions: List submissions for multiple assignments (own, read-only status)" },
  modules: { path: "/api/v1/courses/:course/modules", query: [["include[]", "items"], ["include[]", "content_details"], ["per_page", "50"]], scope: "url:GET|/api/v1/courses/:course_id/modules", doc: "Modules: List modules" },
  "module-items": { path: "/api/v1/courses/:course/modules/:module/items", query: [["include[]", "content_details"], ["per_page", "50"]], scope: "url:GET|/api/v1/courses/:course_id/modules/:module_id/items", doc: "Modules: List module items" },
  pages: { path: "/api/v1/courses/:course/pages", query: [["per_page", "50"]], scope: "url:GET|/api/v1/courses/:course_id/pages", doc: "Pages: List pages" },
  "page-body": { path: "/api/v1/courses/:course/pages/:page", query: [], scope: "url:GET|/api/v1/courses/:course_id/pages/:url_or_id", doc: "Pages: Show page" },
  files: { path: "/api/v1/courses/:course/files", query: [["per_page", "50"]], scope: "url:GET|/api/v1/courses/:course_id/files", doc: "Files: List files" },
  "calendar-events": { path: "/api/v1/calendar_events", query: [["type", "event"], ["per_page", "50"]], scope: "url:GET|/api/v1/calendar_events", doc: "Calendar Events: List calendar events" },
};

export function canvasScopesFor(resources: ProviderResource[]): string[] {
  return [...new Set(resources.map(resource => CANVAS_ENDPOINTS[resource].scope))];
}

export function canvasUrlFor(read: ProviderReadRequest, tenantOrigin: string): URL {
  const endpoint = CANVAS_ENDPOINTS[read.resource];
  const path = endpoint.path
    .replace(":course", encodeURIComponent(read.params.course ?? ""))
    .replace(":module", encodeURIComponent(read.params.module ?? ""))
    .replace(":page", encodeURIComponent(read.params.page ?? ""));
  const url = new URL(path, tenantOrigin);
  for (const [key, value] of endpoint.query) url.searchParams.append(key, value);
  if (read.resource === "calendar-events") {
    for (const context of read.params.contexts ?? []) url.searchParams.append("context_codes[]", "course_" + context);
    url.searchParams.set("start_date", read.params.startDate ?? "");
    url.searchParams.set("end_date", read.params.endDate ?? "");
  }
  return url;
}

/** Query keys Canvas adds to pagination links (page numbers or bookmarks). */
const PAGINATION_KEYS = new Set(["page", "per_page"]);

/**
 * A provider rel="next" link is followed only if it stays on the tenant origin, on the same endpoint path, keeps every
 * original query parameter and adds nothing but pagination keys. Anything else is refused (contract 14.3).
 */
export function validateNextLink(next: string, original: URL): URL | null {
  let url: URL;
  try { url = new URL(next); } catch { return null; }
  if (url.origin !== original.origin || url.pathname !== original.pathname || url.username || url.password || url.hash) return null;
  const originalPairs = [...original.searchParams.entries()].filter(([key]) => !PAGINATION_KEYS.has(key));
  const nextPairs = [...url.searchParams.entries()];
  for (const [key, value] of nextPairs) {
    if (PAGINATION_KEYS.has(key)) { if (!/^[A-Za-z0-9:_=-]{1,200}$/.test(value)) return null; continue; }
    if (!originalPairs.some(([k, v]) => k === key && v === value)) return null;
  }
  for (const [key, value] of originalPairs) if (!nextPairs.some(([k, v]) => k === key && v === value)) return null;
  return url;
}

/** Parses an RFC 8288 Link header and returns the rel="next" target, if any. Header names are case-insensitive. */
export function nextLinkFrom(header: string | null): string | null {
  if (!header || header.length > 8000) return null;
  for (const part of header.split(",")) {
    const match = part.match(/^\s*<([^>]+)>\s*;(.*)$/);
    if (!match) continue;
    if (/\brel\s*=\s*"?([^";]*\s)?next(\s[^";]*)?"?/i.test(match[2])) return match[1];
  }
  return null;
}
