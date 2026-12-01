import { safeExternalUrl } from "./external-links";
import type { ProviderLink } from "./provider-model";

/**
 * Where the student actually does and turns in a provider assignment (Phase 5.0.2; established NORTHSTAR routing:
 * docs/PHASE4-CAPABILITY-AND-ACCEPTANCE.md section 3, docs/PHASE3-ASSIGNMENT-ARCHITECTURE.md "Google Assignments vs
 * Google Drive"). NORTHSTAR organizes the work and opens the right place; it never submits, launches a tool itself or
 * claims a submission (NS-SCOPE-001).
 *
 * Rules, first match wins, from official Canvas fields only (never from a title or a guess):
 * 1. External tool (submission type external_tool): the tool's own place. An LTI tool can only be opened through
 *    Canvas's launch (NORTHSTAR must not forge a launch), so the link is the Canvas assignment page, named for the tool.
 * 2. A Google document linked in the official instructions: that document.
 * 3. Writing, upload, PDF annotation, URL or media submissions: the Canvas assignment page, where they are turned in.
 * 4. Quiz or discussion: the Canvas page (NORTHSTAR has no quiz or discussion engine).
 * 5. On paper / no submission: no online destination.
 * The plain Canvas link is always offered as well, but it does not replace the destination as the primary action.
 */
export type DestinationKind = "external-tool" | "google-document" | "canvas-turn-in" | "canvas-activity" | "no-online-submission";

export interface AssignmentDestination {
  kind: DestinationKind;
  /** Primary action label. */
  label: string;
  /** null when there is no online destination. */
  url: string | null;
  note: string;
  /** The official Canvas assignment page, shown as a secondary link when it is not already the primary destination. */
  providerLink: string | null;
}

export interface DestinationFields {
  submissionTypes: string[];
  externalToolUrl: string | null;
  htmlUrl: string | null;
  descriptionLinks: ProviderLink[];
}

const TOOL_NAMES: Array<[RegExp, string]> = [
  [/^assignments\.google\.com$/, "Google Assignments"],
  [/(^|\.)turnitin\.com$/, "Turnitin"],
];
const GOOGLE_DOCUMENT_HOSTS = /^(docs|drive)\.google\.com$/;
const TURN_IN_TYPES = ["online_text_entry", "online_upload", "online_url", "media_recording", "student_annotation"];

function host(url: string | null): string | null {
  const safe = safeExternalUrl(url);
  return safe ? new URL(safe).hostname.toLowerCase() : null;
}

export function toolName(externalToolUrl: string | null): string {
  const name = host(externalToolUrl);
  return (name && TOOL_NAMES.find(([pattern]) => pattern.test(name))?.[1]) ?? "the course's external tool";
}

export function resolveAssignmentDestination(fields: DestinationFields, providerName = "Canvas"): AssignmentDestination {
  const page = safeExternalUrl(fields.htmlUrl);
  const types = new Set(fields.submissionTypes);
  const result = (kind: DestinationKind, label: string, url: string | null, note: string): AssignmentDestination => ({ kind, label, url, note, providerLink: page && page !== url ? page : null });
  if (types.has("external_tool")) {
    const tool = toolName(fields.externalToolUrl);
    return result("external-tool", "Open " + tool, page, "Opens through " + providerName + ", which signs you in to " + tool + ". Work and turn in there; NORTHSTAR does not launch tools or submit for you.");
  }
  const document = fields.descriptionLinks.map(link => safeExternalUrl(link.url)).find(url => url !== null && GOOGLE_DOCUMENT_HOSTS.test(new URL(url).hostname));
  if (document) {
    return result("google-document", "Open the Google document", document, "Linked in the official instructions. Turn the work in the way the assignment says" + (page ? " (" + providerName + " link below)." : "."));
  }
  if (TURN_IN_TYPES.some(type => types.has(type))) {
    return result("canvas-turn-in", "Open in " + providerName + " to complete and turn in", page, types.has("student_annotation") ? "This is PDF annotation work; it is completed and turned in in " + providerName + "." : "This work is turned in on the " + providerName + " assignment page.");
  }
  if (types.has("online_quiz") || types.has("discussion_topic")) {
    return result("canvas-activity", "Open the " + (types.has("online_quiz") ? "quiz" : "discussion") + " in " + providerName, page, "Quizzes and discussions happen in " + providerName + "; NORTHSTAR only organizes them.");
  }
  return result("no-online-submission", "No online submission", null, "Turn this in the way your teacher directs (for example on paper).");
}
