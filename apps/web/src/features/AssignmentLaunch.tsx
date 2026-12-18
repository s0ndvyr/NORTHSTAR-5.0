import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Smartphone } from "lucide-react";
import type { AcademicAssignment } from "../domain/academic";
import { resolveAssignmentDestination } from "../domain/assignment-destination";
import { assignmentLaunch, isAppleMobile } from "../domain/assignment-launch";
import { useProjectionIndex } from "../provider/useProviderStore";

/**
 * The two official ways out of an assignment (5.0.6.5, docs/5.0.6/QUALITY-OF-LIFE-5.0.6.5.md §2), used on the assignment
 * page and on every assignment row: "Open in NORTHSTAR" (the Canvas app on iPad) and "Open in Browser". The title of an
 * assignment always leads to NORTHSTAR's information page; these two lead to the official assignment.
 */
export function AssignmentLaunchActions({ assignment, compact = false }: { assignment: Pick<AcademicAssignment, "id" | "title" | "source">; compact?: boolean }) {
  const index = useProjectionIndex();
  const detail = index.assignments.get(assignment.id);
  const providerName = index.mode === "simulated" ? "Simulated provider" : "Canvas";
  const launch = assignmentLaunch({
    destination: detail ? resolveAssignmentDestination(detail.record.fields, providerName) : null,
    sourceUrl: detail?.record.externalRef.sourceUrl ?? null, source: assignment.source,
  });
  const [fallback, setFallback] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (launch.unavailable || !launch.browser) return compact ? null : <p className="launch-unavailable">{launch.unavailable}</p>;
  const apple = typeof navigator !== "undefined" && isAppleMobile(navigator);
  const toApp = apple && launch.appName === "Canvas" && launch.app !== null;
  // If the Canvas app does not take over (not installed, or the link is not one it handles), the page stays visible:
  // say so and offer the browser, instead of leaving the student wondering.
  const watch = () => {
    if (!toApp) return;
    let left = false;
    const away = () => { left = true; };
    document.addEventListener("visibilitychange", away, { once: true });
    window.addEventListener("pagehide", away, { once: true });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { if (!left && document.visibilityState === "visible") setFallback(true); }, 1800);
  };
  const where = launch.appName === "Google" ? "the Google document" : toApp ? "the Canvas app" : "Canvas (in a new tab; on iPad it opens the Canvas app)";
  return <div className={"launch-actions" + (compact ? " is-compact" : "")} role="group" aria-label={"Open the official assignment: " + assignment.title}>
    <a className="primary-action" href={toApp ? launch.app! : launch.browser} {...(toApp ? {} : { target: "_blank", rel: "noopener noreferrer" })} onClick={watch} aria-label={"Open in NORTHSTAR (" + where + ")"}><Smartphone size={13} aria-hidden="true"/>Open in NORTHSTAR</a>
    <a className="quiet-action" href={launch.browser} target="_blank" rel="noopener noreferrer" aria-label="Open in Browser">Open in Browser<ArrowUpRight size={12} aria-hidden="true"/></a>
    {fallback && <p className="launch-fallback" role="status">The Canvas app did not open. If it is not installed, get Canvas Student from the App Store, or use Open in Browser.</p>}
  </div>;
}
