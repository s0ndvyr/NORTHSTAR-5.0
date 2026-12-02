import type { AcademicSnapshot, ResourceType, StudyCard } from "./academic";
import { safeExternalUrl } from "./external-links";
import type { ProviderViewIndex } from "./academic-projection";
import type { CoverageRow } from "./content-coverage";
import type { HistoryEntry, PersonalOverlay, ProviderState } from "./provider-store";
import type { RecordOf } from "./provider-model";
import { courseState } from "./course-lifecycle";

/**
 * Unified academic library (Phase 5.0.3; RESOURCE-LIBRARY-AND-PROVENANCE-SPECIFICATION.md). Owner decisions A/A/A/A/A:
 * 1. Canvas module hierarchy and order are preserved (not flattened);
 * 2. types: lectures, readings, slides, documents, videos, links, datasets, references;
 * 3. resources connect to modules, assignments, topics and study items automatically, with manual correction;
 * 4. study materials keep source references;
 * 5. versions are preserved and updates or removals are identified.
 * One entry per canonical record: a file used in three modules is one entry referenced three times. Pure functions.
 */
export type TypeCertainty = "source" | "inferred" | "yours";
export type EntryStatus = "available" | "locked" | "hidden" | "unavailable" | "removed";
export type RelationBasis = "module-item" | "instructions-link" | "same-module" | "yours";

export interface LibraryRelation {
  assignmentId: string;
  title: string;
  basis: RelationBasis;
  /** Authoritative (from Canvas data) or set by you; "same-module" suggestions are not. */
  definite: boolean;
}

export interface LibraryEntry {
  id: string;
  courseId: string;
  title: string;
  origin: "page" | "file" | "link" | "note" | "reference";
  source: "canvas" | "northstar" | "demo";
  type: ResourceType;
  typeCertainty: TypeCertainty;
  url: string | null;
  status: EntryStatus;
  statusText: string;
  /** Canvas's own last-updated time for the resource (a version reference), when it supplies one. */
  providerUpdatedAt: string | null;
  /** Changes Canvas reported, newest first (from the sync history; no earlier content is stored). */
  versions: Array<{ at: string; kind: HistoryEntry["kind"]; fields: string[]; detail: HistoryEntry["detail"] }>;
  updatedRecently: boolean;
  relations: LibraryRelation[];
  /** Study items whose source references include this entry. */
  studyItems: Array<Pick<StudyCard, "id" | "prompt" | "kind">>;
  moduleNames: string[];
  tags: string[];
  topic: string | null;
  personalNotes: string;
  bookmarked: boolean;
  /** Sanitized page text read for offline use (pages only). */
  bodyText: string | null;
  description: string;
}

export interface LibraryModuleItem {
  key: string;
  position: number;
  indent: number;
  title: string;
  itemType: string;
  /** A library entry (page, file, link) or null for assignments, quizzes, discussions, headers and unknown items. */
  entryId: string | null;
  assignmentId: string | null;
  coverage: CoverageRow;
  url: string | null;
  locked: boolean;
}

export interface LibraryModule { id: string; name: string; position: number; locked: boolean; items: LibraryModuleItem[] }

export interface CourseLibrary {
  courseId: string;
  code: string;
  name: string;
  courseLabel: string;
  official: boolean;
  modules: LibraryModule[];
  /** Canvas pages and files that no module lists (kept, never dropped). */
  unfiled: string[];
  /** Your own notes, links and references for the course. */
  personal: string[];
  /** Canvas resources removed from Canvas that still carry your notes, tags or links (kept so nothing personal is orphaned). */
  removed: string[];
  /** Plain-language access notes (e.g. Canvas does not allow listing files for this course). */
  access: string[];
}

export interface ResourceLibrary { courses: CourseLibrary[]; entries: Map<string, LibraryEntry> }

const RECENT_MS = 14 * 86_400_000;
const VIDEO_HOSTS = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|panopto\.com|kaltura\.com|loom\.com)$/;

/** Library type from source data; the title only refines an inference, it never overrides a source type. */
export function classifyFile(displayName: string, contentType: string | null): { type: ResourceType; certainty: TypeCertainty } {
  const extension = (displayName.toLowerCase().match(/\.([a-z0-9]{1,6})$/)?.[1]) ?? "";
  const mime = (contentType ?? "").toLowerCase();
  if (/^(ppt|pptx|key|odp)$/.test(extension) || mime.includes("presentation")) return { type: "slides", certainty: "source" };
  if (/^(mp4|mov|m4v|webm|avi|mkv)$/.test(extension) || mime.startsWith("video/")) return { type: "video", certainty: "source" };
  if (/^(csv|tsv|xls|xlsx|ods|json|sav|dta|parquet)$/.test(extension) || mime.includes("spreadsheet") || mime === "text/csv") return { type: "dataset", certainty: "source" };
  if (/^(mp3|m4a|wav|aac)$/.test(extension) || mime.startsWith("audio/")) return { type: "lecture", certainty: "inferred" };
  if (/^(png|jpe?g|gif|svg|webp|heic)$/.test(extension) || mime.startsWith("image/")) return { type: "reference", certainty: "inferred" };
  if (/lecture/i.test(displayName)) return { type: "lecture", certainty: "inferred" };
  if (/\b(reading|chapter|article)\b/i.test(displayName)) return { type: "reading", certainty: "inferred" };
  return { type: "document", certainty: extension || mime ? "source" : "inferred" };
}

export function classifyLink(url: string | null, title: string): { type: ResourceType; certainty: TypeCertainty } {
  const safe = safeExternalUrl(url);
  if (safe && VIDEO_HOSTS.test(new URL(safe).hostname.toLowerCase())) return { type: "video", certainty: "inferred" };
  if (/lecture/i.test(title)) return { type: "lecture", certainty: "inferred" };
  return { type: "link", certainty: "source" };
}

interface BuildInput {
  view: AcademicSnapshot;
  index: ProviderViewIndex;
  overlays: Record<string, PersonalOverlay>;
  history: HistoryEntry[];
  /** Raw provider records: lets removed (tombstoned) pages and files with personal data stay visible. */
  records?: ProviderState["records"];
  now?: number;
  includeArchived?: boolean;
}

export function buildResourceLibrary({ view, index, overlays, history, records = {}, now = Date.now(), includeArchived = false }: BuildInput): ResourceLibrary {
  const entries = new Map<string, LibraryEntry>();
  const courses: CourseLibrary[] = [];
  const assignmentTitle = new Map(view.assignments.map(item => [item.id, item.title]));
  const studyBySource = new Map<string, LibraryEntry["studyItems"]>();
  for (const card of view.studyCards ?? []) for (const ref of card.sourceRefs ?? []) {
    if (ref.type !== "resource") continue;
    studyBySource.set(ref.id, [...(studyBySource.get(ref.id) ?? []), { id: card.id, prompt: card.prompt, kind: card.kind ?? "flashcard" }]);
  }
  const versionsOf = (id: string) => history.filter(entry => entry.entityId === id && entry.kind !== "created").sort((a, b) => b.at.localeCompare(a.at))
    .map(entry => ({ at: entry.at, kind: entry.kind, fields: entry.fields, detail: entry.detail }));

  for (const course of view.courses) {
    if (!includeArchived && !courseState(course).inActivePlanning) continue;
    const detail = index.courses.get(course.id);
    const library: CourseLibrary = { courseId: course.id, code: course.code, name: course.name, courseLabel: course.personalLabel ?? "", official: Boolean(detail), modules: [], unfiled: [], personal: [], removed: [], access: [] };
    if (detail) {
      const external = detail.record.externalRef.externalId;
      const pageBySlug = new Map(detail.pages.map(page => [page.fields.slug, page]));
      const fileByExternal = new Map(detail.files.map(file => [file.externalRef.externalId, file]));
      const listed = new Set<string>();
      const moduleOf = new Map<string, string[]>();
      // Assignments listed in each module (authoritative module membership) and their external ids.
      const assignmentByExternal = new Map([...index.assignments.values()].filter(item => item.record.fields.courseId === external).map(item => [item.record.externalRef.externalId, item.record.id]));
      const moduleAssignments = new Map<string, string[]>();
      for (const { module, items } of detail.modules) {
        const libraryModule: LibraryModule = { id: module.id, name: module.fields.name, position: module.fields.position ?? 0, locked: module.fields.state === "locked", items: [] };
        for (const { item, coverage } of items) {
          let entryId: string | null = null;
          let assignmentId: string | null = null;
          if (item.fields.itemType === "Page" && item.fields.pageSlug) entryId = pageBySlug.get(item.fields.pageSlug)?.id ?? null;
          else if (item.fields.itemType === "File" && item.fields.contentExternalId) entryId = fileByExternal.get(item.fields.contentExternalId)?.id ?? null;
          else if (item.fields.itemType === "ExternalUrl" && item.fields.externalUrl) entryId = item.id;
          else if (item.fields.itemType === "Assignment" && item.fields.contentExternalId) assignmentId = assignmentByExternal.get(item.fields.contentExternalId) ?? null;
          if (entryId) { listed.add(entryId); moduleOf.set(entryId, [...(moduleOf.get(entryId) ?? []), module.fields.name]); }
          if (assignmentId) moduleAssignments.set(module.id, [...(moduleAssignments.get(module.id) ?? []), assignmentId]);
          libraryModule.items.push({ key: item.id, position: item.fields.position ?? 0, indent: item.fields.indent, title: item.fields.title, itemType: item.fields.itemType, entryId, assignmentId, coverage, url: safeExternalUrl(item.fields.htmlUrl) ?? safeExternalUrl(item.fields.externalUrl), locked: item.fields.lockedForUser === true });
        }
        libraryModule.items.sort((a, b) => a.position - b.position);
        library.modules.push(libraryModule);
      }
      library.modules.sort((a, b) => a.position - b.position);
      const sameModuleAssignments = (entryId: string) => {
        const ids: string[] = [];
        for (const module of library.modules) if (module.items.some(item => item.entryId === entryId)) ids.push(...(moduleAssignments.get(module.id) ?? []));
        return [...new Set(ids)];
      };
      // Assignments whose official instructions link to a resource URL (authoritative).
      const instructionLinks = new Map<string, string[]>();
      for (const item of index.assignments.values()) {
        if (item.record.fields.courseId !== external) continue;
        for (const link of item.record.fields.descriptionLinks) instructionLinks.set(link.url, [...(instructionLinks.get(link.url) ?? []), item.record.id]);
      }
      const add = (record: RecordOf<"page"> | RecordOf<"file"> | RecordOf<"module-item">, origin: "page" | "file" | "link") => {
        const overlay = overlays[record.id];
        const fields = record.fields as Record<string, unknown>;
        const title = String(origin === "file" ? fields.displayName : fields.title);
        const url = safeExternalUrl(origin === "link" ? fields.externalUrl as string : fields.htmlUrl as string);
        const classified = origin === "file" ? classifyFile(title, fields.contentType as string | null) : origin === "page" ? { type: "reading" as ResourceType, certainty: "inferred" as TypeCertainty } : classifyLink(url, title);
        const locked = fields.lockedForUser === true || fields.locked === true;
        const status: EntryStatus = record.lifecycle === "tombstoned" ? "removed" : record.lifecycle === "unavailable" ? "unavailable" : fields.hidden === true ? "hidden" : locked ? "locked" : "available";
        const relations: LibraryRelation[] = [];
        const push = (relation: LibraryRelation) => { if (!relations.some(existing => existing.assignmentId === relation.assignmentId)) relations.push(relation); };
        for (const id of [...(instructionLinks.get(String(fields.htmlUrl ?? "")) ?? []), ...(origin === "link" ? instructionLinks.get(String(fields.externalUrl ?? "")) ?? [] : [])]) push({ assignmentId: id, title: assignmentTitle.get(id) ?? "Assignment", basis: "instructions-link", definite: true });
        for (const id of overlay?.fields.confirmedAssignmentIds ?? []) push({ assignmentId: id, title: assignmentTitle.get(id) ?? "Assignment no longer available", basis: "yours", definite: true });
        const rejected = new Set(overlay?.fields.rejectedAssignmentIds ?? []);
        for (const id of sameModuleAssignments(record.id)) if (!rejected.has(id)) push({ assignmentId: id, title: assignmentTitle.get(id) ?? "Assignment", basis: "same-module", definite: false });
        const versions = versionsOf(record.id);
        entries.set(record.id, {
          id: record.id, courseId: course.id, title, origin, source: "canvas",
          type: overlay?.fields.resourceType ?? classified.type, typeCertainty: overlay?.fields.resourceType ? "yours" : classified.certainty,
          url, status, statusText: STATUS_TEXT[status], providerUpdatedAt: (fields.providerUpdatedAt as string | null | undefined) ?? null,
          versions, updatedRecently: versions.some(version => version.kind === "changed" && now - Date.parse(version.at) < RECENT_MS),
          relations, studyItems: studyBySource.get(record.id) ?? [], moduleNames: moduleOf.get(record.id) ?? [],
          tags: overlay?.fields.tags ?? [], topic: null, personalNotes: overlay?.fields.personalNotes ?? "", bookmarked: overlay?.fields.bookmarked === true,
          bodyText: origin === "page" ? (fields.bodyText as string | null) : null, description: origin === "file" ? (fields.contentType as string | null ?? "File") : origin === "page" ? "Canvas page" : "External link",
        });
      };
      for (const page of detail.pages) add(page, "page");
      for (const file of detail.files) add(file, "file");
      for (const module of detail.modules) for (const { item } of module.items) if (item.fields.itemType === "ExternalUrl" && item.fields.externalUrl) add(item, "link");
      library.unfiled = [...detail.pages, ...detail.files].map(record => record.id).filter(id => !listed.has(id));
      for (const record of Object.values(records)) {
        if (record.lifecycle !== "tombstoned" || (record.entityType !== "page" && record.entityType !== "file")) continue;
        if ((record.fields as { courseId: string }).courseId !== external || !hasPersonalData(overlays[record.id])) continue;
        add(record as RecordOf<"page"> | RecordOf<"file">, record.entityType);
        library.removed.push(record.id);
      }
      for (const [resource, label] of [["files", "files"], ["pages", "pages"], ["modules", "modules"]] as const) {
        const checkpoint = detail.scopes[resource];
        if (checkpoint?.status === "permission-denied") library.access.push("Canvas does not allow this account to list " + label + " for this course; nothing is shown or assumed for them.");
        else if (checkpoint?.partial) library.access.push("The last read of " + label + " was incomplete; nothing missing from it is treated as removed.");
      }
    }
    for (const resource of (view.resources ?? []).filter(item => item.courseId === course.id && item.source !== "canvas")) {
      const classified: { type: ResourceType; certainty: TypeCertainty } = resource.resourceType ? { type: resource.resourceType, certainty: "yours" }
        : resource.kind === "link" ? classifyLink(resource.url, resource.title) : { type: "reference", certainty: "inferred" };
      entries.set(resource.id, {
        id: resource.id, courseId: course.id, title: resource.title, origin: resource.kind === "link" ? "link" : resource.kind === "reference" ? "reference" : "note",
        source: resource.source === "demo" ? "demo" : "northstar", type: classified.type, typeCertainty: classified.certainty, url: safeExternalUrl(resource.url),
        status: "available", statusText: STATUS_TEXT.available, providerUpdatedAt: null, versions: [], updatedRecently: false,
        relations: (resource.assignmentIds ?? []).map(id => ({ assignmentId: id, title: assignmentTitle.get(id) ?? "Assignment no longer available", basis: "yours" as const, definite: true })),
        studyItems: studyBySource.get(resource.id) ?? [], moduleNames: [], tags: resource.tags ?? [], topic: resource.topic ?? null,
        personalNotes: resource.content, bookmarked: false, bodyText: null, description: resource.description,
      });
      library.personal.push(resource.id);
    }
    if (library.modules.length || library.unfiled.length || library.personal.length || library.removed.length || library.access.length) courses.push(library);
  }
  return { courses, entries };
}

function hasPersonalData(overlay: PersonalOverlay | undefined): boolean {
  const fields = overlay?.fields;
  return Boolean(fields && (fields.personalNotes || fields.tags?.length || fields.confirmedAssignmentIds?.length || fields.bookmarked || fields.resourceType));
}

const STATUS_TEXT: Record<EntryStatus, string> = {
  available: "",
  locked: "Locked in Canvas",
  hidden: "Hidden in Canvas",
  unavailable: "Not returned by Canvas on the last read (not treated as deleted)",
  removed: "Removed from Canvas · your notes and links are kept",
};

export interface LibraryFilter { courseId?: string; type?: ResourceType; assignmentId?: string; status?: "updated" | "attention"; query?: string; studyLinked?: boolean }

/** Flat filter over entries (the hierarchy view is never altered by filtering; it only marks matches). */
export function matchesLibraryFilter(entry: LibraryEntry, filter: LibraryFilter): boolean {
  const query = filter.query?.trim().toLocaleLowerCase();
  return (!filter.courseId || entry.courseId === filter.courseId)
    && (!filter.type || entry.type === filter.type)
    && (!filter.assignmentId || entry.relations.some(relation => relation.assignmentId === filter.assignmentId))
    && (!filter.status || (filter.status === "updated" ? entry.updatedRecently : entry.status !== "available"))
    && (!filter.studyLinked || entry.studyItems.length > 0)
    && (!query || [entry.title, entry.description, entry.personalNotes, ...entry.tags, ...entry.moduleNames].join(" ").toLocaleLowerCase().includes(query));
}

export const RESOURCE_TYPE_LABELS: Record<ResourceType, string> = {
  lecture: "Lecture", reading: "Reading", slides: "Slides", document: "Document", video: "Video", link: "Link", dataset: "Dataset", reference: "Reference",
};
