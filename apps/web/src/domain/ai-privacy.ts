import { buildAssistantContext, type AssistantContextItem } from "./academic-intelligence";
import type { AcademicSnapshot } from "./academic";
import type { ProviderViewIndex } from "./academic-projection";

/**
 * AI privacy controls (Addendum §7). Shared by the app (which builds and SHOWS the context before sending) and the
 * 5.0.5 Worker (which scrubs again before any model call).
 *
 * - Course and assignment information only when the user explicitly selects it: nothing is selected by default, and
 *   "all courses" is never implied.
 * - Grades: off by default, a separate permission for each use (reset after every request).
 * - Personal notes: off by default, a separate permission (also reset after every request).
 * - Never credentials, tokens, cookies or secrets: scrubSecrets() removes them from everything sent, on both sides.
 * - Minimal context: only the selected items, as short labelled facts, with a size limit.
 */
export interface AiContextPermissions {
  /** Explicitly selected courses. Empty: no course or assignment information is sent. */
  courseIds: string[];
  includeAssignments: boolean;
  includeEvents: boolean;
  /** Per use. */
  includeGrades: boolean;
  /** Per use. */
  includeNotes: boolean;
}

export const DEFAULT_AI_PERMISSIONS: AiContextPermissions = Object.freeze({ courseIds: [], includeAssignments: false, includeEvents: false, includeGrades: false, includeNotes: false }) as AiContextPermissions;

/** After a request: the per-use permissions return to off. */
export function afterRequest(permissions: AiContextPermissions): AiContextPermissions {
  return { ...permissions, includeGrades: false, includeNotes: false };
}

/** Categories of information a request with these permissions sends (shown to the user before sending). */
export function contextCategories(permissions: AiContextPermissions): string[] {
  if (permissions.courseIds.length === 0) return ["Only your question (no course information)"];
  return [
    "Course names and instructors for " + permissions.courseIds.length + " selected course" + (permissions.courseIds.length === 1 ? "" : "s"),
    ...(permissions.includeAssignments ? ["Assignment titles, due dates, points and status"] : []),
    ...(permissions.includeEvents ? ["Calendar event titles and times"] : []),
    ...(permissions.includeGrades ? ["Official grades (this request only)"] : []),
    // Notes travel inside assignment items: without assignments, none are sent.
    ...(permissions.includeNotes && permissions.includeAssignments ? ["Your personal notes on assignments (this request only)"] : []),
  ];
}

/** The selected context items; nothing unless courses were explicitly selected. */
export function selectAiContext(view: AcademicSnapshot, index: ProviderViewIndex | null, permissions: AiContextPermissions): AssistantContextItem[] {
  if (permissions.courseIds.length === 0) return [];
  const items = buildAssistantContext(view, index, { courseIds: [...permissions.courseIds], includeOfficialGrades: permissions.includeGrades, includePersonalNotes: permissions.includeNotes });
  return items.filter(item => item.kind === "course" || (item.kind === "assignment" && permissions.includeAssignments) || (item.kind === "event" && permissions.includeEvents) || item.kind === "grade");
}

export const MAX_CONTEXT_CHARS = 12_000;

/** A source as the model and the user see it: [S1] label (provenance, freshness). */
export interface AiSource { ref: string; id: string; kind: AssistantContextItem["kind"]; label: string; provenance: AssistantContextItem["provenance"]; freshness: AssistantContextItem["freshness"] }

/** Serializes the selected items as numbered sources, scrubbed and bounded. Items beyond the limit are left out (and counted). */
export function serializeContext(items: AssistantContextItem[]): { text: string; sources: AiSource[]; omitted: number } {
  const sources: AiSource[] = [];
  const lines: string[] = [];
  let length = 0;
  let omitted = 0;
  for (const item of items) {
    const ref = "S" + (sources.length + 1);
    const facts = Object.entries(item.facts).filter(([, value]) => value !== null && value !== "").map(([key, value]) => key + ": " + String(value)).join("; ");
    const line = scrubSecrets("[" + ref + "] " + item.kind + " · " + item.label + (facts ? " — " + facts : "") + " (source: " + item.provenance + ", " + item.freshness + ")").text;
    if (length + line.length + 1 > MAX_CONTEXT_CHARS) { omitted++; continue; }
    lines.push(line);
    length += line.length + 1;
    sources.push({ ref, id: item.id, kind: item.kind, label: item.label, provenance: item.provenance, freshness: item.freshness });
  }
  return { text: lines.join("\n"), sources, omitted };
}

const SECRET_PATTERNS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[private key removed]"],
  [/\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]{12,}/gi, "[credential removed]"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[token removed]"],                     // JWT
  [/\b\d{3,6}~[A-Za-z0-9]{40,80}\b/g, "[token removed]"],                                                       // Canvas access token
  [/\b(?:sk|pk|rk)[-_](?:live|test|proj)?[-_]?[A-Za-z0-9]{16,}\b/g, "[key removed]"],                          // API keys (sk-…)
  [/\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{20,}\b/g, "[token removed]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[key removed]"],
  [/\bxox[abpors]-[A-Za-z0-9-]{10,}\b/g, "[token removed]"],
  [/\b(?:password|passwd|passphrase|pwd|secret|api[_ -]?key|access[_ -]?token|refresh[_ -]?token|client[_ -]?secret|cookie|session[_ -]?id)\b\s*[:=]\s*\S+/gi, "[secret removed]"],
  [/\b(?:northstar_owner|northstar_bff_session)=[A-Za-z0-9_-]+/g, "[cookie removed]"],
  [/\bpbkdf2-sha256\$\d+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+/g, "[secret removed]"],
  [/\b[A-Za-z0-9+/_-]{48,}={0,2}(?![A-Za-z0-9])/g, "[long token removed]"],                                     // long opaque strings
];

/** Removes credentials, tokens, cookies, keys and other secrets. Applied to every text sent to a model, on both sides. */
export function scrubSecrets(text: string): { text: string; redactions: number } {
  let redactions = 0;
  let result = text;
  for (const [pattern, replacement] of SECRET_PATTERNS) result = result.replace(pattern, () => { redactions++; return replacement; });
  return { text: result, redactions };
}
