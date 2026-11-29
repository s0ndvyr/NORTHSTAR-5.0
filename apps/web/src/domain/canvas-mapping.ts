import type { ProviderReadRequest } from "./canvas-resources";
import { providerPlainText, sanitizeProviderHtml, tenantUrl, type SanitizedContent } from "./provider-content";
import { safeExternalUrl } from "./external-links";
import type {
  AnyMappedProviderObject, CanvasModuleItemType, ExternalReference, FeedbackComment, MappedProviderObject, ProviderEntityType,
  ProviderFieldsByType, ProviderLink, RubricAssessmentEntry, RubricCriterion,
} from "./provider-model";

/**
 * Canvas -> canonical mapping (NS-CAN-001, NS-CAN-003, CAI-DEC-03). Input is untrusted JSON from the BFF; every value is
 * validated. A record that fails validation is rejected (counted, never partially stored). A whole page that is not an
 * array of objects is a schema failure for that page.
 *
 * Rules applied (CANVAS-CAPABILITY-AND-AUTHORITY-MATRIX.md 3.1, CANONICAL-ACADEMIC-DATA-MODEL.md 10.5):
 * - IDs are strings. A numeric ID outside the safe-integer range cannot be trusted (precision is already lost) and the
 *   record is rejected; the BFF requests string IDs (Accept: application/json+canvas-string-ids).
 * - Timestamps must carry Z or an offset; they are normalized to UTC ISO 8601. A timestamp without zone information is
 *   ambiguous and becomes null (unknown), never "interpreted" in the device's zone.
 * - Optional and permission-dependent values stay null: null is not 0, false or "not submitted".
 */
export interface CanvasMappingContext {
  tenantScope: string;
  /** https origin of the connected Canvas tenant, e.g. "https://canvas.example.edu". */
  tenantOrigin: string;
}

export interface MappedPage {
  objects: AnyMappedProviderObject[];
  /** External IDs seen in this page, including rejected records whose ID was readable (they must not count as "missing"). */
  seenExternalIds: string[];
  rejected: number;
  /** A record was rejected and its ID could not be read, so deletion detection for this scope is not safe. */
  identityIncomplete: boolean;
  /** Module external IDs whose items were not returned inline and need a module-items read. */
  moduleItemFollowUps: string[];
  profile?: { externalId: string; name: string | null };
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

export function idString(value: unknown): string | null {
  if (typeof value === "string" && /^[0-9]{1,20}$/.test(value)) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return String(value);
  return null;
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/;
export function instant(value: unknown): string | null {
  if (typeof value !== "string" || !INSTANT.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function nonNegative(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}
function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function bool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}
function token(value: unknown, max = 60): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_.:-]{1,200}$/.test(value) ? value.slice(0, max) : null;
}
function integer(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function ref(context: CanvasMappingContext, objectType: ProviderEntityType, externalId: string, sourceUrl: string | null): ExternalReference {
  return { provider: "canvas", tenantScope: context.tenantScope, objectType, externalId, sourceUrl };
}
function mapped<T extends ProviderEntityType>(entityType: T, externalRef: ExternalReference, fields: ProviderFieldsByType[T], sourceUpdatedAt: string | null = null): AnyMappedProviderObject {
  return { entityType, externalRef, sourceUpdatedAt, fields } as MappedProviderObject<T> as AnyMappedProviderObject;
}

function courseUiUrl(context: CanvasMappingContext, courseId: string, suffix = ""): string {
  return context.tenantOrigin + "/courses/" + courseId + suffix;
}

function mapTerm(context: CanvasMappingContext, raw: unknown): AnyMappedProviderObject | null {
  if (!isObject(raw)) return null;
  const id = idString(raw.id);
  const name = providerPlainText(raw.name, 120);
  if (!id || !name) return null;
  return mapped("term", ref(context, "term", id, null), { name, startAt: instant(raw.start_at), endAt: instant(raw.end_at) });
}

function mapCourse(context: CanvasMappingContext, raw: Json, out: AnyMappedProviderObject[]): string | null {
  const id = idString(raw.id);
  // course.name may be a user-set nickname when the user has one; original_name carries the official name in that case.
  const name = providerPlainText(typeof raw.original_name === "string" ? raw.original_name : raw.name, 200) ?? providerPlainText(raw.course_code, 200);
  const code = providerPlainText(raw.course_code, 80) ?? name;
  if (!id || !name || !code) return null;
  const term = mapTerm(context, raw.term);
  if (term) out.push(term);
  const termId = idString(raw.enrollment_term_id) ?? (term ? term.externalRef.externalId : null);
  const teachers = Array.isArray(raw.teachers)
    ? raw.teachers.map(item => (isObject(item) ? providerPlainText(item.display_name, 120) : null)).filter((item): item is string => item !== null)
    : null;
  out.push(mapped("course", ref(context, "course", id, courseUiUrl(context, id)), {
    name, courseCode: code, workflowState: token(raw.workflow_state) ?? "unknown", termId,
    startAt: instant(raw.start_at), endAt: instant(raw.end_at), timeZone: typeof raw.time_zone === "string" && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(raw.time_zone) ? raw.time_zone : null,
    instructors: teachers, htmlUrl: courseUiUrl(context, id), uuid: token(raw.uuid, 64),
  }));
  return id;
}

function mapEnrollment(context: CanvasMappingContext, raw: Json): AnyMappedProviderObject | null {
  const id = idString(raw.id);
  const courseId = idString(raw.course_id);
  const type = token(raw.type);
  if (!id || !courseId || !type) return null;
  const grades = isObject(raw.grades) ? raw.grades : {};
  return mapped("enrollment", ref(context, "enrollment", id, null), {
    courseId, enrollmentType: type, enrollmentState: token(raw.enrollment_state) ?? "unknown", sectionExternalId: idString(raw.course_section_id),
    currentScore: finiteNumber(grades.current_score), finalScore: finiteNumber(grades.final_score),
    currentGrade: providerPlainText(grades.current_grade, 20), finalGrade: providerPlainText(grades.final_grade, 20),
    gradesHtmlUrl: tenantUrl(grades.html_url, context.tenantOrigin),
  });
}

function mapAssignmentGroup(context: CanvasMappingContext, raw: Json, courseId: string): AnyMappedProviderObject | null {
  const id = idString(raw.id);
  const name = providerPlainText(raw.name, 120);
  if (!id || !name) return null;
  return mapped("assignment-group", ref(context, "assignment-group", id, null), { courseId, name, position: integer(raw.position), groupWeight: finiteNumber(raw.group_weight) });
}

function mapRubric(raw: unknown): RubricCriterion[] | null {
  if (!Array.isArray(raw)) return null;
  const criteria: RubricCriterion[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!isObject(item)) continue;
    const id = token(item.id, 64);
    const description = providerPlainText(item.description, 300);
    if (!id || !description) continue;
    const ratings = Array.isArray(item.ratings)
      ? item.ratings.slice(0, 20).filter(isObject).map(rating => ({ description: providerPlainText(rating.description, 200) ?? "", points: nonNegative(rating.points) }))
      : [];
    criteria.push({ id, description, points: nonNegative(item.points), ratings });
  }
  return criteria;
}

function mapAssignment(context: CanvasMappingContext, raw: Json, courseId: string): AnyMappedProviderObject | null {
  const id = idString(raw.id);
  const title = providerPlainText(raw.name, 300);
  if (!id || !title) return null;
  if (raw.course_id !== undefined && idString(raw.course_id) !== courseId) return null;
  const description: SanitizedContent = sanitizeProviderHtml(raw.description);
  const tool = isObject(raw.external_tool_tag_attributes) ? safeExternalUrl(typeof raw.external_tool_tag_attributes.url === "string" ? raw.external_tool_tag_attributes.url : null) : null;
  const htmlUrl = tenantUrl(raw.html_url, context.tenantOrigin);
  return mapped("assignment", ref(context, "assignment", id, htmlUrl), {
    courseId, assignmentGroupId: idString(raw.assignment_group_id), title, descriptionText: description.text, descriptionLinks: description.links,
    dueAt: instant(raw.due_at), unlockAt: instant(raw.unlock_at), lockAt: instant(raw.lock_at), pointsPossible: nonNegative(raw.points_possible),
    gradingType: token(raw.grading_type), submissionTypes: Array.isArray(raw.submission_types) ? raw.submission_types.map(item => token(item)).filter((item): item is string => item !== null).slice(0, 10) : [],
    published: bool(raw.published), lockedForUser: bool(raw.locked_for_user), lockExplanation: providerPlainText(raw.lock_explanation, 400),
    htmlUrl, externalToolUrl: tool, allowedAttempts: integer(raw.allowed_attempts), omitFromFinalGrade: bool(raw.omit_from_final_grade),
    rubric: mapRubric(raw.rubric), providerUpdatedAt: instant(raw.updated_at),
  }, instant(raw.updated_at));
}

function mapComments(raw: unknown): FeedbackComment[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).filter(isObject).map(item => ({
    authorName: providerPlainText(item.author_name, 120),
    createdAt: instant(item.created_at),
    text: sanitizeProviderHtml(item.comment, 4000).text,
  })).filter(item => item.text.length > 0);
}

function mapRubricAssessment(raw: unknown): RubricAssessmentEntry[] {
  if (!isObject(raw)) return [];
  return Object.entries(raw).slice(0, 50).filter(([key, value]) => token(key, 64) && isObject(value)).map(([criterionId, value]) => ({
    criterionId, points: nonNegative((value as Json).points), comments: providerPlainText((value as Json).comments, 1000) ?? "",
  }));
}

function mapSubmission(context: CanvasMappingContext, raw: Json, courseId: string): AnyMappedProviderObject | null {
  const id = idString(raw.id);
  const assignmentId = idString(raw.assignment_id);
  if (!id || !assignmentId) return null;
  return mapped("submission-state", ref(context, "submission-state", id, courseUiUrl(context, courseId, "/assignments/" + assignmentId)), {
    courseId, assignmentId, workflowState: token(raw.workflow_state) ?? "unknown",
    submittedAt: instant(raw.submitted_at), gradedAt: instant(raw.graded_at), postedAt: instant(raw.posted_at),
    late: bool(raw.late), missing: bool(raw.missing), excused: bool(raw.excused),
    score: finiteNumber(raw.score), grade: providerPlainText(raw.grade, 20), attempt: integer(raw.attempt),
    comments: mapComments(raw.submission_comments), rubricAssessment: mapRubricAssessment(raw.rubric_assessment),
  });
}

const MODULE_ITEM_TYPES: CanvasModuleItemType[] = ["File", "Page", "Discussion", "Assignment", "Quiz", "SubHeader", "ExternalUrl", "ExternalTool"];

function mapModuleItem(context: CanvasMappingContext, raw: Json, courseId: string, moduleId: string): AnyMappedProviderObject | null {
  const id = idString(raw.id);
  const title = providerPlainText(raw.title, 300);
  const rawType = typeof raw.type === "string" ? raw.type.slice(0, 40) : "";
  if (!id || !title || !rawType) return null;
  const itemType = (MODULE_ITEM_TYPES as string[]).includes(rawType) ? rawType as CanvasModuleItemType : "Unknown";
  const details = isObject(raw.content_details) ? raw.content_details : {};
  const completion = isObject(raw.completion_requirement) ? token(raw.completion_requirement.type) : null;
  return mapped("module-item", ref(context, "module-item", id, tenantUrl(raw.html_url, context.tenantOrigin)), {
    courseId, moduleId, title, itemType, rawType, position: integer(raw.position), indent: integer(raw.indent) ?? 0,
    htmlUrl: tenantUrl(raw.html_url, context.tenantOrigin), externalUrl: safeExternalUrl(typeof raw.external_url === "string" ? raw.external_url : null),
    contentExternalId: idString(raw.content_id), pageSlug: typeof raw.page_url === "string" && /^[a-z0-9][a-z0-9_.~-]{0,199}$/i.test(raw.page_url) ? raw.page_url : null,
    completionRequirement: completion, lockedForUser: bool(details.locked_for_user), published: bool(raw.published),
  });
}

function mapModule(context: CanvasMappingContext, raw: Json, courseId: string, out: AnyMappedProviderObject[], followUps: string[]): string | null {
  const id = idString(raw.id);
  const name = providerPlainText(raw.name, 200);
  if (!id || !name) return null;
  const itemCount = integer(raw.items_count);
  out.push(mapped("module", ref(context, "module", id, courseUiUrl(context, courseId, "/modules")), {
    courseId, name, position: integer(raw.position), unlockAt: instant(raw.unlock_at), state: token(raw.state),
    requireSequentialProgress: bool(raw.require_sequential_progress), itemCount, published: bool(raw.published),
  }));
  // Canvas omits inline items for large modules; those need a separate module-items read.
  if (Array.isArray(raw.items)) {
    for (const item of raw.items) if (isObject(item)) { const value = mapModuleItem(context, item, courseId, id); if (value) out.push(value); }
  } else if (itemCount === null || itemCount > 0) followUps.push(id);
  return id;
}

function mapPage(context: CanvasMappingContext, raw: Json, courseId: string, withBody: boolean): AnyMappedProviderObject | null {
  const id = idString(raw.page_id);
  const title = providerPlainText(raw.title, 300);
  const slug = typeof raw.url === "string" && /^[a-z0-9][a-z0-9_.~-]{0,199}$/i.test(raw.url) ? raw.url : null;
  if (!id || !title || !slug) return null;
  const body = withBody ? sanitizeProviderHtml(raw.body) : null;
  const updatedAt = instant(raw.updated_at);
  return mapped("page", ref(context, "page", id, tenantUrl(raw.html_url, context.tenantOrigin)), {
    courseId, title, slug, htmlUrl: tenantUrl(raw.html_url, context.tenantOrigin), providerUpdatedAt: updatedAt,
    published: bool(raw.published), frontPage: bool(raw.front_page), lockedForUser: bool(raw.locked_for_user),
    bodyText: body ? body.text : null, bodyLinks: body ? body.links : [], bodyTruncated: body ? body.truncated : false,
    bodyVersion: body ? updatedAt ?? "unversioned" : null,
  }, updatedAt);
}

function mapFile(context: CanvasMappingContext, raw: Json, courseId: string): AnyMappedProviderObject | null {
  const id = idString(raw.id);
  const displayName = providerPlainText(raw.display_name ?? raw.filename, 255);
  if (!id || !displayName) return null;
  // raw.url is a signed download URL (verifier); it is never stored. The Canvas UI URL is stable and needs a session.
  const htmlUrl = courseUiUrl(context, courseId, "/files/" + id);
  return mapped("file", ref(context, "file", id, htmlUrl), {
    courseId, displayName, contentType: typeof raw["content-type"] === "string" && /^[\w.+-]+\/[\w.+-]+$/.test(raw["content-type"]) ? raw["content-type"] : null,
    sizeBytes: nonNegative(raw.size), providerUpdatedAt: instant(raw.updated_at), locked: bool(raw.locked), hidden: bool(raw.hidden),
    lockedForUser: bool(raw.locked_for_user), htmlUrl,
  }, instant(raw.updated_at));
}

function mapCalendarEvent(context: CanvasMappingContext, raw: Json): AnyMappedProviderObject | null {
  const id = idString(raw.id);
  const title = providerPlainText(raw.title, 300);
  const startAt = instant(raw.start_at);
  const contextCode = typeof raw.context_code === "string" && /^(course|user|group|account)_[0-9]{1,20}$/.test(raw.context_code) ? raw.context_code : null;
  if (!id || !title || !startAt || !contextCode) return null;
  let endAt = instant(raw.end_at);
  if (endAt && Date.parse(endAt) < Date.parse(startAt)) endAt = null;
  const courseId = contextCode.startsWith("course_") ? contextCode.slice(7) : null;
  return mapped("calendar-event", ref(context, "calendar-event", id, tenantUrl(raw.html_url, context.tenantOrigin)), {
    courseId, contextCode, title, startAt, endAt, allDay: raw.all_day === true, locationName: providerPlainText(raw.location_name, 200),
    descriptionText: sanitizeProviderHtml(raw.description, 4000).text, htmlUrl: tenantUrl(raw.html_url, context.tenantOrigin),
    workflowState: token(raw.workflow_state), timeZone: null,
  });
}

/**
 * Maps one validated page of a provider read. Throws ProviderSchemaError when the page itself has the wrong shape
 * (the caller treats that page as failed and commits nothing from it).
 */
export class ProviderSchemaError extends Error {}

export function mapCanvasPage(request: ProviderReadRequest, items: unknown, context: CanvasMappingContext): MappedPage {
  const result: MappedPage = { objects: [], seenExternalIds: [], rejected: 0, identityIncomplete: false, moduleItemFollowUps: [] };
  if (request.resource === "profile" || request.resource === "page-body") {
    if (!isObject(items)) throw new ProviderSchemaError("expected an object");
    if (request.resource === "profile") {
      const id = idString(items.id);
      if (!id) throw new ProviderSchemaError("profile without a valid id");
      result.profile = { externalId: id, name: providerPlainText(items.name ?? items.short_name, 120) };
      return result;
    }
    const value = mapPage(context, items, request.params.course!, true);
    if (!value) throw new ProviderSchemaError("page body without valid identity");
    result.objects.push(value);
    result.seenExternalIds.push(value.externalRef.externalId);
    return result;
  }
  if (!Array.isArray(items)) throw new ProviderSchemaError("expected an array");
  const course = request.params.course ?? "";
  for (const item of items) {
    if (!isObject(item)) { result.rejected += 1; result.identityIncomplete = true; continue; }
    const before = result.objects.length;
    let primaryId: string | null = null;
    switch (request.resource) {
      case "courses": primaryId = mapCourse(context, item, result.objects); break;
      case "enrollments": { const value = mapEnrollment(context, item); if (value) { result.objects.push(value); primaryId = value.externalRef.externalId; } break; }
      case "assignment-groups": { const value = mapAssignmentGroup(context, item, course); if (value) { result.objects.push(value); primaryId = value.externalRef.externalId; } break; }
      case "assignments": { const value = mapAssignment(context, item, course); if (value) { result.objects.push(value); primaryId = value.externalRef.externalId; } break; }
      case "submissions": { const value = mapSubmission(context, item, course); if (value) { result.objects.push(value); primaryId = value.externalRef.externalId; } break; }
      case "modules": primaryId = mapModule(context, item, course, result.objects, result.moduleItemFollowUps); break;
      case "module-items": { const value = mapModuleItem(context, item, course, request.params.module!); if (value) { result.objects.push(value); primaryId = value.externalRef.externalId; } break; }
      case "pages": { const value = mapPage(context, item, course, false); if (value) { result.objects.push(value); primaryId = value.externalRef.externalId; } break; }
      case "files": { const value = mapFile(context, item, course); if (value) { result.objects.push(value); primaryId = value.externalRef.externalId; } break; }
      case "calendar-events": { const value = mapCalendarEvent(context, item); if (value) { result.objects.push(value); primaryId = value.externalRef.externalId; } break; }
    }
    if (primaryId) {
      for (const object of result.objects.slice(before)) result.seenExternalIds.push(object.externalRef.externalId);
    } else {
      result.objects.length = before;
      result.rejected += 1;
      const readable = idString(item.id ?? item.page_id);
      if (readable) result.seenExternalIds.push(readable); else result.identityIncomplete = true;
    }
  }
  return result;
}

/** Links a module item to the canonical entity it points at, when the target type is retrieved by NORTHSTAR. */
export function moduleItemTargetType(itemType: ProviderFieldsByType["module-item"]["itemType"]): ProviderEntityType | null {
  if (itemType === "Assignment") return "assignment";
  if (itemType === "Page") return "page";
  if (itemType === "File") return "file";
  return null;
}

export type { ProviderLink };
