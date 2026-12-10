import type { AcademicAssignment, AcademicCourse, AcademicEvent, AcademicResource, AcademicSnapshot, AcademicTerm, GradeItem, ProviderAssignmentState } from "./academic";
import { CONTENT_COVERAGE, coverageForItemType, type CoverageRow } from "./content-coverage";
import { isTimeZone } from "./academic-extensions";
import { dateKeyOf } from "./timezone";
import type { ProviderLifecycle, RecordOf } from "./provider-model";
import { hidesLocalDemo, localRecordsForProviderView, providerFallbackTerm, type LocalFilterSummary } from "./data-source";
import {
  latestSuccessfulSync, recordFreshness, recordsOfType, scopeRefreshFailed,
  type ConflictRecord, type Freshness, type OverlayReconciliation, type PersonalOverlay, type ProviderState, type SyncCheckpoint,
} from "./provider-store";

/**
 * Unified workspace projection (NS-CAI-001, NS-CAI-010, CAI-DEC-01). Every workspace reads ONE view built from the
 * canonical sources: the v1 local workspace snapshot (NORTHSTAR and demo records) and the 5.0.1 provider store
 * (official Canvas records + NORTHSTAR personal overlays). The view is rebuildable and never persisted: writes go to the
 * owning store (v1 repository for local records, overlay service for provider records).
 *
 * Projection rules (status-1 etc. are the rule names in the field authority matrix):
 * - status-1 (v2, 5.0.2): providerState (Submitted/Graded, source canvas) comes only from the provider-owned submission
 *   state; personalStatus only from the NORTHSTAR overlay. Both may be present; a local action can never produce providerState.
 * - Official due dates come only from the assignment record; calendar deadlines are projected from it, not duplicated.
 * - Tombstoned provider records leave the working lists; unavailable ones stay visible and are labelled.
 */
export const PROJECTION_RULE_VERSION = "projection-1";
const COLOURS = ["blue", "violet", "teal", "amber", "rose", "slate"];

export interface ProviderEntityInfo {
  entityType: "course" | "assignment" | "calendar-event" | "grade" | "resource";
  recordId: string;
  lifecycle: ProviderLifecycle;
  freshness: Freshness;
  /** The latest read attempt of the record's scope failed (freshness still reflects the last successful read). */
  refreshFailed: boolean;
  observedAt: string;
  sourceUrl: string | null;
}

export interface AssignmentProviderDetail {
  record: RecordOf<"assignment">;
  submission: RecordOf<"submission-state"> | null;
  group: RecordOf<"assignment-group"> | null;
  overlay: PersonalOverlay | null;
  /** Module items in this course that point at this assignment (materials context). */
  moduleContext: Array<{ module: string; item: string }>;
  history: ProviderState["history"];
}

export interface CourseProviderDetail {
  record: RecordOf<"course">;
  term: RecordOf<"term"> | null;
  enrollment: RecordOf<"enrollment"> | null;
  overlay: PersonalOverlay | null;
  groups: Array<RecordOf<"assignment-group">>;
  modules: Array<{ module: RecordOf<"module">; items: Array<{ item: RecordOf<"module-item">; coverage: CoverageRow }> }>;
  pages: Array<RecordOf<"page">>;
  files: Array<RecordOf<"file">>;
  scopes: Record<string, SyncCheckpoint | undefined>;
}

export interface ProviderViewIndex {
  connected: boolean;
  mode: "canvas" | "simulated" | null;
  lastSuccessfulSync: string | null;
  entities: Map<string, ProviderEntityInfo>;
  assignments: Map<string, AssignmentProviderDetail>;
  courses: Map<string, CourseProviderDetail>;
  openConflicts: ConflictRecord[];
  pendingReconciliation: number;
  /** Overlays whose provider record no longer exists in the store (preserved personal data). */
  orphanedOverlays: PersonalOverlay[];
  /** 5.0.5.7 data-source policy: whether demo fixtures were left out of this view, and how many records were (never deleted). */
  localFilter: LocalFilterSummary & { hidesLocalDemo: boolean };
}

export interface WorkspaceProjection { view: AcademicSnapshot; index: ProviderViewIndex }

function colourFor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return COLOURS[hash % COLOURS.length];
}

/**
 * status-1 (v2): the provider-owned state comes only from the provider's submission record; the personal planning status
 * comes only from the NORTHSTAR overlay. The two are separate fields and never derived from each other.
 */
export function providerAssignmentState(submission: RecordOf<"submission-state"> | null): ProviderAssignmentState | undefined {
  const state = submission?.lifecycle === "active" ? submission.fields.workflowState : null;
  if (!submission || !state) return undefined;
  if (state === "graded" && submission.fields.excused !== true) return { status: "graded", source: "canvas", observedAt: submission.observedAt };
  if (state === "submitted" || state === "pending_review" || (state === "graded" && submission.fields.excused === true)) return { status: "submitted", source: "canvas", observedAt: submission.observedAt };
  return undefined;
}

/** 5.0.3: personal library fields of a Canvas resource (your corrections), never official data. */
function resourceOverlay(overlay: PersonalOverlay | undefined): Partial<AcademicResource> {
  if (!overlay) return {};
  const fields = overlay.fields;
  return {
    ...(fields.resourceType ? { resourceType: fields.resourceType } : {}),
    ...(fields.tags?.length ? { tags: fields.tags } : {}),
    ...(fields.confirmedAssignmentIds?.length ? { assignmentIds: fields.confirmedAssignmentIds } : {}),
  };
}

export function reconciliationLabel(state: OverlayReconciliation): string {
  switch (state) {
    case "saved-locally": return "Saved on this device";
    case "pending-reconciliation": return "Saved on this device · pending check against Canvas";
    case "reconciled": return "Saved on this device · checked against current Canvas data";
    case "needs-review": return "Needs your review";
  }
}

export function projectWorkspace(stored: AcademicSnapshot, provider: ProviderState, now: number = Date.now()): WorkspaceProjection {
  const connected = provider.connection?.state === "connected";
  // 5.0.5.7: one policy (data-source.ts) decides whether demo fixtures may sit beside provider records. They never do.
  const hideDemo = hidesLocalDemo(provider);
  const filtered = hideDemo ? localRecordsForProviderView(stored) : { snapshot: stored, hidden: { hiddenDemoRecords: 0, hiddenPersonalRecords: 0 } };
  const local = filtered.snapshot;
  const index: ProviderViewIndex = {
    connected, mode: provider.connection?.mode ?? null, lastSuccessfulSync: latestSuccessfulSync(provider),
    entities: new Map(), assignments: new Map(), courses: new Map(),
    openConflicts: provider.conflicts.filter(conflict => conflict.state !== "resolved"),
    pendingReconciliation: Object.values(provider.overlays).filter(overlay => overlay.reconciliation === "pending-reconciliation").length,
    orphanedOverlays: Object.values(provider.overlays).filter(overlay => !provider.records[overlay.entityId]),
    localFilter: { hidesLocalDemo: hideDemo, ...filtered.hidden },
  };
  const visible = (lifecycle: ProviderLifecycle) => lifecycle !== "tombstoned";
  const info = (entityType: ProviderEntityInfo["entityType"], record: { id: string; lifecycle: ProviderLifecycle; observedAt: string; externalRef: { sourceUrl: string | null } }, viewId = record.id) => {
    const full = provider.records[record.id];
    index.entities.set(viewId, { entityType, recordId: record.id, lifecycle: record.lifecycle, freshness: full ? recordFreshness(provider, full, now) : "unknown", refreshFailed: full ? scopeRefreshFailed(provider, full.scopeKey) : false, observedAt: record.observedAt, sourceUrl: record.externalRef.sourceUrl });
  };

  const terms = new Map(recordsOfType(provider, "term").map(term => [term.externalRef.externalId, term]));
  const coursesByExternal = new Map<string, RecordOf<"course">>();
  const courses: AcademicCourse[] = [];
  const enrollments = recordsOfType(provider, "enrollment");
  const groups = recordsOfType(provider, "assignment-group");
  const modules = recordsOfType(provider, "module");
  const items = recordsOfType(provider, "module-item");
  const pages = recordsOfType(provider, "page");
  const files = recordsOfType(provider, "file");
  for (const course of recordsOfType(provider, "course").filter(record => visible(record.lifecycle))) {
    coursesByExternal.set(course.externalRef.externalId, course);
    const overlay = provider.overlays[course.id] ?? null;
    const external = course.externalRef.externalId;
    courses.push({
      id: course.id, code: course.fields.courseCode, name: course.fields.name,
      instructor: course.fields.instructors === null ? "Instructor not shared" : course.fields.instructors.join(", ") || "No instructor listed",
      termId: course.fields.termId ? "provider-term-" + course.fields.termId : local.term.id, color: overlay?.fields.color ?? colourFor(course.id), progress: 0,
      source: "canvas", updatedAt: course.updatedAt,
      // 5.0.3: personal information from the overlay; the official lifecycle stays the provider's (never merged).
      ...(overlay?.fields.personalLabel ? { personalLabel: overlay.fields.personalLabel } : {}),
      ...(overlay?.fields.personalGoals ? { personalGoals: overlay.fields.personalGoals } : {}),
      ...(overlay?.fields.personalNotes ? { personalNotes: overlay.fields.personalNotes } : {}),
      ...(overlay?.fields.visibility && overlay.fields.visibility !== "active" ? { visibility: overlay.fields.visibility } : {}),
      ...(overlay?.fields.visibilityChangedAt ? { visibilityChangedAt: overlay.fields.visibilityChangedAt } : {}),
      officialState: course.lifecycle === "archived" || course.fields.workflowState === "completed" ? "concluded" : course.lifecycle === "unavailable" ? "unavailable" : "active",
    });
    info("course", course);
    const scopeKeys = ["assignments", "submissions", "assignment-groups", "modules", "pages", "files"].map(resource => resource + "/course:" + external);
    index.courses.set(course.id, {
      record: course, term: course.fields.termId ? terms.get(course.fields.termId) ?? null : null,
      enrollment: enrollments.find(item => item.fields.courseId === external && item.lifecycle !== "tombstoned") ?? null, overlay,
      groups: groups.filter(group => group.fields.courseId === external && visible(group.lifecycle)).sort((a, b) => (a.fields.position ?? 0) - (b.fields.position ?? 0)),
      modules: modules.filter(module => module.fields.courseId === external && visible(module.lifecycle)).sort((a, b) => (a.fields.position ?? 0) - (b.fields.position ?? 0)).map(module => ({
        module,
        items: items.filter(item => item.fields.moduleId === module.externalRef.externalId && item.fields.courseId === external && visible(item.lifecycle))
          .sort((a, b) => (a.fields.position ?? 0) - (b.fields.position ?? 0)).map(item => ({ item, coverage: coverageForItemType(item.fields.itemType) })),
      })),
      pages: pages.filter(page => page.fields.courseId === external && visible(page.lifecycle)).sort((a, b) => a.fields.title.localeCompare(b.fields.title)),
      files: files.filter(file => file.fields.courseId === external && visible(file.lifecycle)).sort((a, b) => a.fields.displayName.localeCompare(b.fields.displayName)),
      scopes: Object.fromEntries(scopeKeys.map(key => [key.split("/")[0], provider.checkpoints[key]])),
    });
  }
  const courseIdFor = (external: string | null) => (external ? coursesByExternal.get(external)?.id : undefined);

  const submissions = new Map(recordsOfType(provider, "submission-state").filter(item => visible(item.lifecycle)).map(item => [item.fields.courseId + "/" + item.fields.assignmentId, item]));
  const assignments: AcademicAssignment[] = [];
  const gradeItems: GradeItem[] = [];
  const assignmentIdByExternal = new Map<string, string>();
  for (const record of recordsOfType(provider, "assignment").filter(item => visible(item.lifecycle))) {
    const courseId = courseIdFor(record.fields.courseId);
    if (!courseId) continue; // the course itself is tombstoned: its coursework is history only
    assignmentIdByExternal.set(record.externalRef.externalId, record.id);
    const overlay = provider.overlays[record.id] ?? null;
    const submission = submissions.get(record.fields.courseId + "/" + record.externalRef.externalId) ?? null;
    assignments.push({
      id: record.id, courseId, title: record.fields.title, description: record.fields.descriptionText, dueAt: record.fields.dueAt, pointsPossible: record.fields.pointsPossible,
      ...(overlay?.fields.personalStatus ? { personalStatus: overlay.fields.personalStatus } : {}),
      ...(providerAssignmentState(submission) ? { providerState: providerAssignmentState(submission) } : {}),
      priority: overlay?.fields.priority ?? "normal", estimatedMinutes: overlay?.fields.estimatedMinutes ?? 0,
      personalNotes: overlay?.fields.personalNotes ?? "",
      ...(overlay?.fields.personalTargetAt ? { personalTargetAt: overlay.fields.personalTargetAt } : {}),
      source: "canvas", updatedAt: record.updatedAt,
    });
    info("assignment", record);
    const courseRecord = coursesByExternal.get(record.fields.courseId)!;
    index.assignments.set(record.id, {
      record, submission, overlay, group: groups.find(group => group.externalRef.externalId === record.fields.assignmentGroupId && group.fields.courseId === record.fields.courseId) ?? null,
      moduleContext: index.courses.get(courseRecord.id)!.modules.flatMap(entry => entry.items.filter(item => item.item.fields.itemType === "Assignment" && item.item.fields.contentExternalId === record.externalRef.externalId).map(item => ({ module: entry.module.fields.name, item: item.item.fields.title }))),
      history: provider.history.filter(entry => entry.entityId === record.id || (submission && entry.entityId === submission.id)),
    });
    if (submission && submission.lifecycle === "active") {
      const fields = submission.fields;
      const status: GradeItem["status"] | null = fields.excused ? "excused" : fields.workflowState === "graded" && fields.score !== null ? "graded" : fields.missing ? "missing" : fields.workflowState === "submitted" || fields.workflowState === "pending_review" || fields.workflowState === "graded" ? "pending" : null;
      if (status && record.fields.pointsPossible !== null && record.fields.pointsPossible > 0) {
        const id = "grd-" + submission.id;
        gradeItems.push({
          id, courseId, assignmentId: record.id, title: record.fields.title, score: status === "graded" ? fields.score : null, pointsPossible: record.fields.pointsPossible, status,
          feedback: fields.comments.length ? fields.comments[fields.comments.length - 1].text : undefined, gradedAt: fields.gradedAt ?? undefined, source: "canvas", updatedAt: submission.updatedAt,
        });
        info("grade", submission, id);
      }
    }
  }

  const events: AcademicEvent[] = [];
  for (const record of recordsOfType(provider, "calendar-event").filter(item => item.lifecycle === "active")) {
    const courseId = courseIdFor(record.fields.courseId);
    // 5.0.3: provider timestamps are kept as given (never reinterpreted); all-day events keep their calendar dates in the
    // provider's time zone, and a missing end stays an instant (endsAt = startsAt).
    const courseZone = record.fields.courseId ? coursesByExternal.get(record.fields.courseId)?.fields.timeZone ?? null : null;
    const zoneSource = record.fields.timeZone ?? courseZone;
    const zone = zoneSource && isTimeZone(zoneSource) ? zoneSource : undefined;
    const allDay = record.fields.allDay && zone ? { allDay: true, startDate: dateKeyOf(Date.parse(record.fields.startAt), zone), endDate: dateKeyOf(Math.max(Date.parse(record.fields.startAt), Date.parse(record.fields.endAt ?? record.fields.startAt) - 1), zone) } : {};
    // 5.0.4 universal event editing: the student's personal adjustment (overlay) is shown; Canvas's values are kept in
    // `adjustment.official`. A later Canvas change to an adjusted field is flagged, never applied over the adjustment.
    const officialNotes = [record.fields.locationName, record.fields.descriptionText].filter(Boolean).join(" · ");
    const official = { title: record.fields.title, startsAt: record.fields.startAt, endsAt: record.fields.endAt ?? record.fields.startAt, ...(record.fields.locationName ? { location: record.fields.locationName } : {}), notes: officialNotes };
    const adjust = provider.overlays[record.id]?.entityType === "calendar-event" ? provider.overlays[record.id] : undefined;
    const a = adjust?.fields;
    const shown = { ...official };
    const adjusted: string[] = [];
    if (a?.eventTitle) { shown.title = a.eventTitle; adjusted.push("title"); }
    if (a?.eventStartsAt) { shown.startsAt = a.eventStartsAt; adjusted.push("startsAt"); }
    if (a?.eventEndsAt) { shown.endsAt = a.eventEndsAt; adjusted.push("endsAt"); }
    if (Date.parse(shown.endsAt) < Date.parse(shown.startsAt)) shown.endsAt = shown.startsAt;
    if (a?.eventLocation) { shown.location = a.eventLocation; adjusted.push("location"); }
    if (a?.personalNotes) { shown.notes = a.personalNotes; adjusted.push("notes"); }
    if (typeof a?.reminderMinutes === "number") adjusted.push("reminderMinutes");
    const officialField: Record<string, string> = { title: "title", startsAt: "startAt", endsAt: "endAt", location: "locationName", notes: "descriptionText" };
    const changedSince = Boolean(adjust) && adjusted.some(field => { const at = (record.fieldChangedAt as Record<string, string | undefined>)[officialField[field] ?? ""]; return at !== undefined && at > adjust!.updatedAt; });
    events.push({
      id: record.id, title: shown.title, kind: "institution", startsAt: shown.startsAt, endsAt: shown.endsAt,
      courseId, notes: shown.notes, source: "canvas", updatedAt: record.updatedAt,
      ...(shown.location ? { location: shown.location } : {}), ...(typeof a?.reminderMinutes === "number" ? { reminderMinutes: a.reminderMinutes } : {}),
      ...(zone ? { timeZone: zone } : {}), ...(adjusted.some(field => field === "startsAt" || field === "endsAt") ? {} : allDay),
      ...(adjusted.length ? { adjustment: { fields: adjusted, official, updatedAt: adjust!.updatedAt, canvasChangedSince: changedSince } } : {}),
    });
    info("calendar-event", record);
  }

  const resources: AcademicResource[] = [];
  for (const page of pages.filter(item => visible(item.lifecycle))) {
    const courseId = courseIdFor(page.fields.courseId);
    if (!courseId) continue;
    resources.push({ id: page.id, courseId, title: page.fields.title, kind: "page", description: page.fields.lockedForUser ? "Canvas page · locked in Canvas" : "Canvas page", url: page.fields.htmlUrl ?? "", content: page.fields.bodyText ?? "", createdAt: page.createdAt, updatedAt: page.updatedAt, source: "canvas", ...resourceOverlay(provider.overlays[page.id]) });
    info("resource", page);
  }
  for (const file of files.filter(item => visible(item.lifecycle))) {
    const courseId = courseIdFor(file.fields.courseId);
    if (!courseId) continue;
    const size = file.fields.sizeBytes === null ? "size unknown" : file.fields.sizeBytes >= 1_048_576 ? (file.fields.sizeBytes / 1_048_576).toFixed(1) + " MB" : Math.max(1, Math.round(file.fields.sizeBytes / 1024)) + " KB";
    resources.push({ id: file.id, courseId, title: file.fields.displayName, kind: "file", description: "Canvas file · " + (file.fields.contentType ?? "unknown type") + " · " + size, url: file.fields.htmlUrl ?? "", content: "", createdAt: file.createdAt, updatedAt: file.updatedAt, source: "canvas", ...resourceOverlay(provider.overlays[file.id]) });
    info("resource", file);
  }
  for (const item of items.filter(entry => visible(entry.lifecycle) && entry.fields.itemType === "ExternalUrl" && entry.fields.externalUrl)) {
    const courseId = courseIdFor(item.fields.courseId);
    if (!courseId) continue;
    resources.push({ id: item.id, courseId, title: item.fields.title, kind: "link", description: "External link from a Canvas module", url: item.fields.externalUrl!, content: "", createdAt: item.createdAt, updatedAt: item.updatedAt, source: "canvas", ...resourceOverlay(provider.overlays[item.id]) });
    info("resource", item);
  }

  // The workspace term follows the connected institution when one of its terms is current.
  const currentTerm = [...terms.values()].find(term => term.lifecycle !== "tombstoned" && term.fields.startAt && term.fields.endAt && Date.parse(term.fields.startAt) <= now && now <= Date.parse(term.fields.endAt));
  const providerTerm: AcademicTerm | null = currentTerm ? { id: "provider-term-" + currentTerm.externalRef.externalId, name: currentTerm.fields.name, startsAt: currentTerm.fields.startAt!, endsAt: currentTerm.fields.endAt! } : null;
  // The demo term is demo data too: with provider records it gives way to the provider's term (never to invented dates).
  const term: AcademicTerm = connected && providerTerm ? providerTerm
    : hideDemo && local.term.source === "demo" ? providerTerm ?? providerFallbackTerm(provider, now) : local.term;

  const view: AcademicSnapshot = {
    ...local,
    term,
    courses: [...local.courses, ...courses],
    assignments: [...local.assignments, ...assignments],
    events: [...(local.events ?? []), ...events],
    gradeItems: [...(local.gradeItems ?? []), ...gradeItems],
    resources: [...(local.resources ?? []), ...resources],
  };
  return { view, index };
}

export function isProviderEntity(index: ProviderViewIndex, id: string): boolean {
  return index.entities.has(id);
}

export { CONTENT_COVERAGE };
