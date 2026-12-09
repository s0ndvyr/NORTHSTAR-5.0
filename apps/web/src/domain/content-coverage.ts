import type { CanvasModuleItemType } from "./provider-model";

/**
 * Provider capability and course-content coverage matrix (NS-CAN-003; docs/5.0.1/COURSE-CONTENT-COVERAGE-MATRIX.md is
 * the same table in prose). The UI reads this matrix to disclose what NORTHSTAR does not retrieve or show, so
 * unsupported content is never silently omitted. "link-only" means NORTHSTAR shows the provider title and opens the
 * original Canvas destination, where the activity is completed (NS-SCOPE-001: no quiz engine, no submission, no
 * discussion posting, no LTI launch).
 */
export type CoverageSupport = "full" | "partial" | "link-only" | "not-supported";

export interface CoverageRow {
  contentType: string;
  support: CoverageSupport;
  retrieve: boolean;
  metadata: boolean;
  display: boolean;
  linkToProvider: boolean;
  relationships: boolean;
  availability: boolean;
  note: string;
}

const row = (contentType: string, support: CoverageSupport, flags: [boolean, boolean, boolean, boolean, boolean, boolean], note: string): CoverageRow => {
  const [retrieve, metadata, display, linkToProvider, relationships, availability] = flags;
  return { contentType, support, retrieve, metadata, display, linkToProvider, relationships, availability, note };
};

export const CONTENT_COVERAGE: readonly CoverageRow[] = [
  row("Institution / account identity", "partial", [true, true, true, false, true, false], "Tenant host and the current user's ID and name only; no account administration."),
  row("Terms", "full", [true, true, true, false, true, true], "From the course term include; dates may be unknown."),
  row("Courses", "full", [true, true, true, true, true, true], "Official name, code, term, dates, state; concluded courses are kept as archived history. User nicknames are not stored as the official name."),
  row("Enrollments (own)", "full", [true, true, true, false, true, true], "Own enrollment type, state and section. Other users' enrollments are never requested."),
  row("Instructors", "partial", [true, true, true, false, true, false], "Teacher display names when Canvas includes them (permission-dependent); no roster or contact details."),
  row("Course participants / roster", "not-supported", [false, false, false, false, false, false], "Not requested (least privilege)."),
  row("Assignments", "full", [true, true, true, true, true, true], "Instructions (as text), dates, points, grading type, availability and locks, submission types (descriptive only)."),
  row("Assignment groups and weights", "full", [true, true, true, false, true, false], "Used to label groups; weighted course calculations are not performed (estimates only)."),
  row("Assignment materials (description links)", "partial", [true, true, true, true, true, false], "https links from the description are listed; embedded media and inline images are not shown."),
  row("Official submission status", "full", [true, true, true, true, true, false], "Read-only provider status, submitted/graded times, late/missing/excused flags. Never inferred from NORTHSTAR activity."),
  row("Official scores and grades", "partial", [true, true, true, true, true, false], "Only what Canvas shows the student; hidden or unposted scores stay unknown."),
  row("Instructor feedback (comments)", "full", [true, true, true, true, true, false], "Submission comment text and author; attachments on comments are not retrieved."),
  row("Rubrics and rubric assessments", "full", [true, true, true, false, true, false], "Criteria, ratings and the student's assessed points and comments."),
  row("Course grade (enrollment)", "partial", [true, true, true, true, true, false], "Current/final score and grade when visible to the student; never recalculated as official."),
  row("Modules", "full", [true, true, true, true, true, true], "Order, state, unlock dates and sequential requirements."),
  row("Module items", "partial", [true, true, true, true, true, true], "Each item is shown in order; support depends on the item type (see module item rows)."),
  row("Pages", "full", [true, true, true, true, true, true], "Metadata on every sync; body text read on demand, sanitized to plain text and cached; locked pages stay locked."),
  row("Files (metadata)", "partial", [true, true, true, true, true, true], "Name, type, size, dates, lock/hidden state. A course may hide its Files area (permission-denied is shown)."),
  row("File contents / downloads", "link-only", [false, false, false, true, true, false], "Opened in Canvas; signed download URLs are never stored."),
  row("Calendar events", "full", [true, true, true, true, true, true], "Course events two weeks back to four months ahead; deleted events are removed from the agenda."),
  row("Assignment due dates in the calendar", "full", [true, true, true, true, true, true], "Projected from the assignment record, never duplicated."),
  row("Announcements", "link-only", [false, false, false, true, false, false], "Not retrieved in 5.0.1 (discussion topics are outside the approved integration scope); opened in Canvas."),
  row("Discussions", "link-only", [false, false, false, true, false, false], "No posting, replies or mirror (NS-SCOPE-001); module discussion items open in Canvas."),
  row("Quizzes / New Quizzes", "link-only", [false, true, false, true, true, false], "Title and due date (as an assignment) only; taken in Canvas. No quiz engine (NS-SCOPE-001)."),
  row("External tools (LTI)", "link-only", [false, true, false, true, true, false], "Title and Canvas link only; no LTI launch or credential forwarding."),
  row("External URLs", "full", [true, true, true, true, true, false], "https only; opened in a new tab with no referrer."),
  row("Syllabus", "not-supported", [false, false, false, true, false, false], "Not requested in 5.0.1; the course link opens Canvas."),
  row("Inbox / conversations", "not-supported", [false, false, false, false, false, false], "Outside scope."),
  row("Groups, outcomes, collaborations, conferences", "not-supported", [false, false, false, false, false, false], "Outside scope."),
  row("Embedded media (video, audio, iframes)", "not-supported", [false, false, false, true, false, false], "Removed from sanitized text; open the page in Canvas to view it."),
];

const ITEM_COVERAGE: Record<CanvasModuleItemType | "Unknown", CoverageRow> = {
  Page: row("Module item: Page", "full", [true, true, true, true, true, true], "Linked to the cached page."),
  File: row("Module item: File", "partial", [true, true, true, true, true, true], "Metadata shown; open in Canvas to download."),
  Assignment: row("Module item: Assignment", "full", [true, true, true, true, true, true], "Linked to the canonical assignment."),
  Quiz: row("Module item: Quiz", "link-only", [false, true, false, true, true, false], "Complete it in Canvas."),
  Discussion: row("Module item: Discussion", "link-only", [false, true, false, true, true, false], "Participate in Canvas."),
  ExternalUrl: row("Module item: External URL", "full", [true, true, true, true, true, false], "Opens the external site."),
  ExternalTool: row("Module item: External tool", "link-only", [false, true, false, true, true, false], "Launch from Canvas."),
  SubHeader: row("Module item: Sub-header", "full", [true, true, true, false, true, false], "Shown as a heading."),
  Unknown: row("Module item: unrecognised type", "not-supported", [false, true, false, true, true, false], "NORTHSTAR does not recognise this item type; open it in Canvas."),
};

export function coverageForItemType(type: CanvasModuleItemType | "Unknown"): CoverageRow {
  return ITEM_COVERAGE[type];
}

export const MODULE_ITEM_COVERAGE: readonly CoverageRow[] = Object.values(ITEM_COVERAGE);

export const COVERAGE_LABELS: Record<CoverageSupport, string> = {
  full: "Shown in NORTHSTAR",
  partial: "Partly shown",
  "link-only": "Opens in Canvas",
  "not-supported": "Not shown in NORTHSTAR",
};
