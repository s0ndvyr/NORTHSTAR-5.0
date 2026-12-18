import { safeExternalUrl } from "./external-links";
import type { AssignmentDestination } from "./assignment-destination";

/**
 * 5.0.6.5 (milestone 5.0.6.4.1) assignment launch: the two official destinations every assignment offers.
 *
 * NORTHSTAR organizes and explains schoolwork; it never edits, completes or submits an assignment. Each assignment
 * therefore has exactly two ways out, both to the official record and never to a manufactured address:
 *
 *  - "Open in NORTHSTAR" (owner decision, the primary action): opens the official assignment in the Canvas app on iPad.
 *    The Canvas Student app registers the `canvas-student://` scheme; the deep link keeps the exact Canvas host and path
 *    (course and assignment ids), so it is the same assignment, not a search. A Google document opens through its own
 *    https link, which iPadOS hands to the Google app when it is installed.
 *  - "Open in Browser": the same official https address in the default browser (Safari on iPad).
 *
 * Only official links from the projection are used: the destination resolved from Canvas fields, else the Canvas page.
 */
export interface AssignmentLaunch {
  /** The official https address (both actions lead here); null when the assignment has none. */
  browser: string | null;
  /** The address the primary action opens: the Canvas app deep link, or the https address for Google documents. */
  app: string | null;
  /** Which app the primary action opens. */
  appName: "Canvas" | "Google" | null;
  /** Why there is nothing to open (shown instead of the actions). */
  unavailable: string | null;
}

const GOOGLE = /^(docs|drive|classroom)\.google\.com$/;

/** The Canvas Student app's deep link for an https Canvas page; null for anything that is not a plain https page. */
export function canvasAppLink(url: string | null, canvasHost: string | null): string | null {
  const safe = safeExternalUrl(url);
  if (!safe || !canvasHost) return null;
  const parsed = new URL(safe);
  if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== canvasHost.toLowerCase()) return null;
  return "canvas-student://" + parsed.host + parsed.pathname + parsed.search;
}

export function assignmentLaunch(input: { destination: AssignmentDestination | null; sourceUrl: string | null; source: "canvas" | "northstar" | "demo" }): AssignmentLaunch {
  if (input.source !== "canvas") return { browser: null, app: null, appName: null, unavailable: input.source === "demo" ? "Demo assignment: there is no official Canvas page to open." : "Your own NORTHSTAR assignment: it has no official Canvas page." };
  const page = safeExternalUrl(input.destination?.providerLink ?? null) ?? safeExternalUrl(input.sourceUrl);
  const primary = safeExternalUrl(input.destination?.url ?? null) ?? page;
  if (!primary) return { browser: null, app: null, appName: null, unavailable: "Canvas did not provide a link for this assignment. Open it from the course in Canvas." };
  const host = new URL(primary).hostname.toLowerCase();
  if (GOOGLE.test(host)) return { browser: primary, app: primary, appName: "Google", unavailable: null };
  const canvasHost = new URL(page ?? primary).hostname;
  return { browser: primary, app: canvasAppLink(primary, canvasHost), appName: "Canvas", unavailable: null };
}

/** iPad and iPhone (iPadOS reports itself as a Mac with touch). Only there is the Canvas app deep link attempted. */
export function isAppleMobile(nav: { userAgent: string; platform?: string; maxTouchPoints?: number }): boolean {
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1);
}
