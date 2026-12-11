import { useMemo, useState, type FormEvent } from "react";
import { NavLink, useSearchParams } from "react-router-dom";
import { ArrowUpRight, Bookmark, BookmarkCheck, ChevronDown, ChevronRight, FolderTree, Library, Pencil, Plus, Save, Search, Trash2, X } from "lucide-react";
import { RESOURCE_TYPES, type AcademicResource, type AcademicResourceKind, type AcademicSnapshot, type ResourceType } from "../domain/academic";
import { createResource, deleteResource, updateResource, type ResourceInput } from "../domain/academic-repository";
import { buildResourceLibrary, matchesLibraryFilter, RESOURCE_TYPE_LABELS, type LibraryEntry, type LibraryFilter } from "../domain/resource-library";
import { courseState } from "../domain/course-lifecycle";
import { useProjectionIndex, useProvider } from "../provider/useProviderStore";
import { originLabel, type LocalWorkspace } from "./shared";

/**
 * Resource library (Phase 5.0.3; RESOURCE-LIBRARY-AND-PROVENANCE-SPECIFICATION.md). Canvas modules keep their order and
 * structure; each canonical page, file or link appears once and is referenced from every module that lists it. Types and
 * relationships carry their basis (from Canvas, inferred, or yours). Your corrections are personal overlays: Canvas is
 * never changed. Filters narrow what is shown without flattening the hierarchy.
 */
const BASIS_LABELS = { "module-item": "Listed in the module", "instructions-link": "Linked from the assignment instructions", "same-module": "Suggested: same module", yours: "Linked by you" } as const;
const CERTAINTY_LABELS = { source: "from the file type", inferred: "inferred", yours: "set by you" } as const;
const OVERLAY_TYPE = { page: "page", file: "file", link: "module-item" } as const;

function ResourceEditor({ courses, assignments, initial, onSave, onCancel }: { courses: AcademicSnapshot["courses"]; assignments: AcademicSnapshot["assignments"]; initial?: AcademicResource; onSave: (input: ResourceInput) => void; onCancel: () => void }) {
  const [courseId, setCourseId] = useState(initial?.courseId ?? courses[0]?.id ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [kind, setKind] = useState<AcademicResourceKind>(initial?.kind ?? "note");
  const [resourceType, setResourceType] = useState<ResourceType | "">(initial?.resourceType ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [content, setContent] = useState(initial?.content ?? "");
  const [topic, setTopic] = useState(initial?.topic ?? "");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [linked, setLinked] = useState<string[]>(initial?.assignmentIds ?? []);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const tagList = [...new Set(tags.split(",").map(tag => tag.trim()).filter(Boolean))].slice(0, 30);
    onSave({ courseId, title, kind, description, url, content, resourceType: resourceType || undefined, topic: topic.trim() || undefined, tags: tagList.length ? tagList : undefined, assignmentIds: linked.filter(id => assignments.some(item => item.id === id && item.courseId === courseId)) });
  };
  const courseAssignments = assignments.filter(item => item.courseId === courseId);
  return <form className="panel editor-panel" onSubmit={submit}>
    <div className="panel-head"><div><span className="eyebrow">{initial ? "EDIT RESOURCE" : "NEW RESOURCE"}</span><h3>{initial ? "Update resource" : "Add to your library"}</h3></div><button type="button" className="icon-action" aria-label="Close editor" onClick={onCancel}><X size={17}/></button></div>
    <div className="editor-grid">
      <label>Resource title<input required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Chapter notes"/></label>
      <label>Course<select value={courseId} onChange={e => setCourseId(e.target.value)}>{courses.map(c => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}</select></label>
      <label>Resource kind<select value={kind} onChange={e => setKind(e.target.value as AcademicResourceKind)}><option value="note">Personal note</option><option value="reference">Reference</option><option value="link">External link</option></select></label>
      <label>Library type<select value={resourceType} onChange={e => setResourceType(e.target.value as ResourceType | "")}><option value="">Decide automatically</option>{RESOURCE_TYPES.map(type => <option key={type} value={type}>{RESOURCE_TYPE_LABELS[type]}</option>)}</select></label>
      <label>HTTPS URL<input type="url" required={kind === "link"} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…"/></label>
      <label>Topic<input maxLength={120} value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. Enzymes"/></label>
      <label className="wide">Tags<input value={tags} onChange={e => setTags(e.target.value)} placeholder="Comma separated, e.g. exam 2, lab"/></label>
      <label className="wide">Description<textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="What is this resource useful for?"/></label>
      <label className="wide">Notes / content<textarea rows={5} value={content} onChange={e => setContent(e.target.value)} placeholder="Add your notes or a short summary…"/></label>
      {courseAssignments.length > 0 && <fieldset className="wide resource-links"><legend>Supports assignments</legend>{courseAssignments.map(item => <label key={item.id} className="cal-check"><input type="checkbox" checked={linked.includes(item.id)} onChange={e => setLinked(current => e.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))}/>{item.title}</label>)}</fieldset>}
    </div>
    <p className="editor-hint">External resources must use HTTPS. Resources are stored locally in this browser.</p>
    <div className="editor-actions"><button type="button" className="quiet-action" onClick={onCancel}>Cancel</button><button type="submit" className="primary-action"><Save size={14}/>{initial ? "Save resource" : "Add resource"}</button></div>
  </form>;
}

/** `courseId` (5.0.6.1): the course workspace's Materials tab — this course's library only, whatever its lifecycle. */
export function ResourceLibraryWorkspace({ view, workspace, courseId }: { view: AcademicSnapshot; workspace: LocalWorkspace; courseId?: string }) {
  const provider = useProvider();
  const index = useProjectionIndex();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [type, setType] = useState<ResourceType | "">("");
  const [status, setStatus] = useState<"" | "updated" | "attention">("");
  const [studyLinked, setStudyLinked] = useState(false);
  const [editor, setEditor] = useState<"new" | string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const course = courseId ?? params.get("course") ?? "";
  const [includeArchived, setIncludeArchived] = useState(Boolean(courseId) || params.get("archived") === "1");
  const setParam = (key: string, value: string) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next, { replace: true }); };
  const library = useMemo(() => buildResourceLibrary({ view, index, overlays: provider.state.overlays, history: provider.state.history, records: provider.state.records, includeArchived }),
    [view, index, provider.state.overlays, provider.state.history, provider.state.records, includeArchived]);
  const filter: LibraryFilter = { courseId: course || undefined, type: type || undefined, status: status || undefined, studyLinked, query };
  const filtering = Boolean(type || status || studyLinked || query.trim());
  const matches = (id: string | null) => id !== null && library.entries.has(id) && matchesLibraryFilter(library.entries.get(id)!, filter);
  const entries = [...library.entries.values()].filter(item => !courseId || item.courseId === courseId);
  const resources = view.resources ?? [];
  const editing = typeof editor === "string" ? resources.find(resource => resource.id === editor) : undefined;
  const save = (input: ResourceInput) => {
    const ok = workspace.apply(snapshot => editor === "new" ? createResource(snapshot, input) : typeof editor === "string" ? updateResource(snapshot, editor, input) : snapshot);
    setMessage(ok ? "" : "Not saved: check the title and that the URL starts with https://.");
    if (ok) setEditor(null);
  };
  const archivedCount = view.courses.filter(item => !courseState(item).inActivePlanning).length;
  const courses = library.courses.filter(item => !course || item.courseId === course);
  const addResource = <button className="primary-action" onClick={() => setEditor("new")}><Plus size={15}/> Add resource</button>;
  return <div className={courseId ? "" : "content workspace-page"}>
    {courseId ? <div className="course-tab-actions">{addResource}</div>
      : <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> COURSE LIBRARY</div><h1>Resources<em>.</em></h1><p>Course materials in their original module order, with your own notes, links and references beside them.</p></div>{addResource}</div>}
    <div className="assignment-summary"><div><strong>{entries.length}</strong><span>Library items</span></div><div><strong>{entries.filter(item => item.source === "canvas").length}</strong><span>From Canvas</span></div><div><strong>{entries.filter(item => item.updatedRecently).length}</strong><span>Updated in 14 days</span></div></div>
    {editor && <ResourceEditor key={editor} courses={view.courses.filter(item => courseState(item).inActivePlanning || item.id === editing?.courseId)} assignments={view.assignments} initial={editing} onSave={save} onCancel={() => setEditor(null)}/>}
    {message && <p className="form-error" role="alert">{message}</p>}
    <section className="panel assignment-panel">
      <div className="assignment-toolbar library-toolbar">
        <label className="assignment-search"><Search size={16}/><input aria-label="Search resources" placeholder="Search titles, notes, tags and modules…" value={query} onChange={e => setQuery(e.target.value)}/></label>
        {!courseId && <label className="filter-control"><select aria-label="Filter resources by course" value={course} onChange={e => setParam("course", e.target.value)}><option value="">All courses</option>{view.courses.filter(item => includeArchived || courseState(item).inActivePlanning).map(c => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>}
        <label className="filter-control"><select aria-label="Filter resources by type" value={type} onChange={e => setType(e.target.value as ResourceType | "")}><option value="">All types</option>{RESOURCE_TYPES.map(item => <option key={item} value={item}>{RESOURCE_TYPE_LABELS[item]}</option>)}</select></label>
        <label className="filter-control"><select aria-label="Filter resources by status" value={status} onChange={e => setStatus(e.target.value as typeof status)}><option value="">Any status</option><option value="updated">Updated recently</option><option value="attention">Locked, hidden or removed</option></select></label>
        <label className="cal-check"><input type="checkbox" checked={studyLinked} onChange={e => setStudyLinked(e.target.checked)}/>Used in study</label>
        {archivedCount > 0 && !courseId && <label className="cal-check"><input type="checkbox" checked={includeArchived} onChange={e => { setIncludeArchived(e.target.checked); setParam("archived", e.target.checked ? "1" : ""); }}/>Include archived and concluded courses</label>}
      </div>
      <div className="library">{courses.map(group => {
        const moduleBlocks = group.modules.map(module => ({ module, items: module.items.filter(item => !filtering || matches(item.entryId)) })).filter(block => !filtering || block.items.length);
        const unfiled = group.unfiled.filter(id => !filtering || matches(id));
        const removed = group.removed.filter(id => !filtering || matches(id));
        const personal = group.personal.filter(id => (!filtering || matches(id)) && (!course || library.entries.get(id)?.courseId === course));
        if (filtering && !moduleBlocks.length && !unfiled.length && !removed.length && !personal.length) return null;
        const entryRow = (id: string, indent = 0, module?: string) => { const entry = library.entries.get(id); return entry ? <EntryRow key={(module ?? "") + id} entry={entry} indent={indent} open={open === (module ?? "") + id} onToggle={() => setOpen(open === (module ?? "") + id ? null : (module ?? "") + id)} view={view} workspace={workspace} onEdit={() => setEditor(id)}/> : null; };
        return <section className="library-course" key={group.courseId} aria-label={group.code + " library"}>
          <header className="library-course-head"><div><span className="eyebrow">{group.code}{group.official ? " · CANVAS COURSE" : ""}</span><h3>{group.name}{group.courseLabel && <small> ({group.courseLabel})</small>}</h3></div><NavLink to={"/courses/" + group.courseId} className="text-link">Course hub <ArrowUpRight size={12}/></NavLink></header>
          {group.access.map(note => <p className="editor-hint library-access" key={note}>{note}</p>)}
          {moduleBlocks.map(({ module, items }) => <div className="library-module" key={module.id}>
            <div className="library-module-head"><FolderTree size={13} aria-hidden="true"/><b>{module.name}</b>{module.locked && <small className="status-pill">Locked in Canvas</small>}</div>
            {items.map(item => item.entryId ? entryRow(item.entryId, item.indent, module.id)
              : item.itemType === "SubHeader" ? <div className="library-subheader" key={item.key} style={{ paddingLeft: 14 + item.indent * 14 }}>{item.title}</div>
                : <div className="library-item is-reference" key={item.key} style={{ paddingLeft: 14 + item.indent * 14 }}><span><b>{item.title}</b><small>{item.itemType === "Assignment" ? "Assignment" : item.itemType} · {item.coverage.support === "full" ? "shown in NORTHSTAR" : "open in Canvas"}{item.locked ? " · locked" : ""}</small></span>
                  {item.assignmentId ? <NavLink className="text-link" to={"/assignments/" + item.assignmentId}>Open assignment <ArrowUpRight size={12}/></NavLink> : item.url ? <a className="text-link" href={item.url} target="_blank" rel="noopener noreferrer">Open in Canvas <ArrowUpRight size={12}/></a> : null}</div>)}
          </div>)}
          {unfiled.length > 0 && <div className="library-module"><div className="library-module-head"><FolderTree size={13} aria-hidden="true"/><b>Not in a module</b></div>{unfiled.map(id => entryRow(id))}</div>}
          {removed.length > 0 && <div className="library-module"><div className="library-module-head"><FolderTree size={13} aria-hidden="true"/><b>Removed from Canvas · kept because you added notes or links</b></div>{removed.map(id => entryRow(id))}</div>}
          {personal.length > 0 && <div className="library-module"><div className="library-module-head"><Library size={13} aria-hidden="true"/><b>Your library</b></div>{personal.map(id => entryRow(id))}</div>}
        </section>;
      })}{!courses.length && <div className="empty-state"><Library size={22}/><b>Your library is clear.</b><span>Add a note, reference or HTTPS link to get started.</span></div>}</div>
      <div className="list-footnote">Canvas pages, files and module links are read-only and keep their source; your types, tags, notes and links are stored on this device only. NORTHSTAR does not keep earlier versions of Canvas files: it records what changed and when.</div>
    </section>
  </div>;
}

function EntryRow({ entry, indent, open, onToggle, view, workspace, onEdit }: { entry: LibraryEntry; indent: number; open: boolean; onToggle: () => void; view: AcademicSnapshot; workspace: LocalWorkspace; onEdit: () => void }) {
  const provider = useProvider();
  const [message, setMessage] = useState("");
  const canvas = entry.source === "canvas";
  const overlayType = OVERLAY_TYPE[entry.origin as keyof typeof OVERLAY_TYPE];
  const overlay = canvas ? provider.state.overlays[entry.id]?.fields : undefined;
  const saveOverlay = async (patch: Record<string, unknown>, description: string) => setMessage((await provider.saveOverlay(overlayType, entry.id, patch, description)).message);
  const resource = !canvas ? (view.resources ?? []).find(item => item.id === entry.id) : undefined;
  const setLocalLinks = (ids: string[]) => { if (resource) setMessage(workspace.apply(snapshot => updateResource(snapshot, resource.id, { assignmentIds: ids })) ? "Saved." : "Not saved."); };
  const confirmLink = (id: string) => canvas ? saveOverlay({ confirmedAssignmentIds: [...new Set([...(overlay?.confirmedAssignmentIds ?? []), id])], rejectedAssignmentIds: (overlay?.rejectedAssignmentIds ?? []).filter(item => item !== id) }, "Confirm link") : setLocalLinks([...new Set([...(resource?.assignmentIds ?? []), id])]);
  const removeLink = (id: string, basis: string) => canvas
    ? saveOverlay(basis === "yours" ? { confirmedAssignmentIds: (overlay?.confirmedAssignmentIds ?? []).filter(item => item !== id) } : { rejectedAssignmentIds: [...new Set([...(overlay?.rejectedAssignmentIds ?? []), id])] }, basis === "yours" ? "Remove link" : "Reject suggested link")
    : setLocalLinks((resource?.assignmentIds ?? []).filter(item => item !== id));
  const candidates = view.assignments.filter(item => item.courseId === entry.courseId && !entry.relations.some(relation => relation.assignmentId === item.id));
  const course = view.courses.find(item => item.id === entry.courseId);
  return <article className={"library-item resource-card" + (entry.status !== "available" ? " is-" + entry.status : "") + (open ? " is-open" : "")} style={{ paddingLeft: 14 + indent * 14 }}>
    <div className="library-item-row">
      <button type="button" className="library-toggle" aria-expanded={open} onClick={onToggle} aria-label={(open ? "Hide details for " : "Show details for ") + entry.title}>{open ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}</button>
      <span className={"type-badge type-" + entry.type}>{RESOURCE_TYPE_LABELS[entry.type]}</span>
      <span className="library-item-main"><b>{entry.title}</b><small>{course?.code} · <span className="resource-origin origin-label">{originLabel(entry.source === "canvas" ? "canvas" : entry.source === "demo" ? "demo" : "northstar")}</span>{entry.statusText ? " · " + entry.statusText : ""}{entry.updatedRecently ? " · updated recently" : ""}{entry.relations.length ? " · " + entry.relations.length + " linked assignment" + (entry.relations.length === 1 ? "" : "s") : ""}{entry.studyItems.length ? " · " + entry.studyItems.length + " study item" + (entry.studyItems.length === 1 ? "" : "s") : ""}</small></span>
      {entry.bookmarked && <BookmarkCheck size={14} aria-label="Bookmarked"/>}
      {entry.url && entry.status !== "removed" && <a className="text-link" href={entry.url} target="_blank" rel="noopener noreferrer">{canvas ? "Open in Canvas" : "Open external resource"} <ArrowUpRight size={12}/></a>}
      {resource ? <span className="resource-actions"><button className="icon-action" aria-label={`Edit ${entry.title}`} onClick={onEdit}><Pencil size={13}/></button><button className="icon-action danger-action" aria-label={`Delete ${entry.title}`} onClick={() => { if (window.confirm(`Delete “${entry.title}” from your local library?`)) workspace.apply(snapshot => deleteResource(snapshot, entry.id)); }}><Trash2 size={13}/></button></span> : null}
    </div>
    {open && <div className="library-detail">
      {entry.description && !canvas && <p>{entry.description}</p>}
      {entry.bodyText && <p className="learn-resource-content">{entry.bodyText.slice(0, 1200)}{entry.bodyText.length > 1200 ? "…" : ""}</p>}
      {!canvas && entry.personalNotes && <div className="resource-content">{entry.personalNotes}</div>}
      <dl className="library-facts">
        <div><dt>Type</dt><dd>{RESOURCE_TYPE_LABELS[entry.type]} <small>({CERTAINTY_LABELS[entry.typeCertainty]})</small>{canvas && <select aria-label={"Library type for " + entry.title} value={overlay?.resourceType ?? ""} onChange={event => event.target.value && saveOverlay({ resourceType: event.target.value }, "Resource type")}><option value="">Change…</option>{RESOURCE_TYPES.map(item => <option key={item} value={item}>{RESOURCE_TYPE_LABELS[item]}</option>)}</select>}</dd></div>
        {entry.moduleNames.length > 0 && <div><dt>Modules</dt><dd>{entry.moduleNames.join(" · ")}</dd></div>}
        {entry.topic && <div><dt>Topic</dt><dd>{entry.topic}</dd></div>}
        {entry.tags.length > 0 && <div><dt>Tags</dt><dd>{entry.tags.join(", ")}</dd></div>}
        {entry.providerUpdatedAt && <div><dt>Canvas version</dt><dd>Updated {new Date(entry.providerUpdatedAt).toLocaleString()}</dd></div>}
      </dl>
      {entry.versions.length > 0 && <div className="library-versions"><b>Changes reported by Canvas</b><ul>{entry.versions.slice(0, 8).map((version, index) => <li key={index}>{new Date(version.at).toLocaleDateString()} · {version.kind === "changed" ? "Changed: " + version.fields.join(", ") : version.kind}{Object.entries(version.detail ?? {}).filter(([, value]) => value && typeof value === "object" && "from" in (value as object)).map(([field, value]) => " · " + field + " was “" + String((value as { from: unknown }).from) + "”").join("")}</li>)}</ul></div>}
      <div className="library-relations"><b>Supports</b>{entry.relations.map(relation => <div className="library-relation" key={relation.assignmentId}><NavLink to={"/assignments/" + relation.assignmentId}>{relation.title}</NavLink><small>{BASIS_LABELS[relation.basis]}</small>
        {relation.basis === "same-module" && <button type="button" className="quiet-action" onClick={() => confirmLink(relation.assignmentId)}>Confirm</button>}
        {(relation.basis === "same-module" || relation.basis === "yours") && <button type="button" className="quiet-action" onClick={() => removeLink(relation.assignmentId, relation.basis)}>{relation.basis === "yours" ? "Remove" : "Not related"}</button>}
      </div>)}{!entry.relations.length && <small>No linked assignments.</small>}
        {candidates.length > 0 && (canvas || resource) && <select aria-label={"Link " + entry.title + " to an assignment"} value="" onChange={event => event.target.value && confirmLink(event.target.value)}><option value="">Link to an assignment…</option>{candidates.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>}
      </div>
      <div className="library-relations"><b>Study items from this source</b>{entry.studyItems.map(item => <div className="library-relation" key={item.id}><span>{item.prompt}</span><small>{item.kind === "practice-question" ? "Practice question" : item.kind === "summary" ? "Summary" : "Flashcard"}</small></div>)}
        <NavLink className="text-link" to={"/study?source=" + encodeURIComponent(entry.id)}>Create a study item from this <ArrowUpRight size={12}/></NavLink></div>
      {canvas && <CanvasPersonalFields entryTitle={entry.title} notes={overlay?.personalNotes ?? ""} tags={overlay?.tags ?? []} bookmarked={overlay?.bookmarked === true} onSave={saveOverlay}/>}
      {message && <p className="editor-hint" role="status">{message}</p>}
    </div>}
  </article>;
}

function CanvasPersonalFields({ entryTitle, notes, tags, bookmarked, onSave }: { entryTitle: string; notes: string; tags: string[]; bookmarked: boolean; onSave: (patch: Record<string, unknown>, description: string) => void }) {
  const [text, setText] = useState(notes);
  const [tagText, setTagText] = useState(tags.join(", "));
  return <form className="library-personal" aria-label={"Your notes for " + entryTitle} onSubmit={event => { event.preventDefault(); const list = [...new Set(tagText.split(",").map(tag => tag.trim()).filter(Boolean))].slice(0, 30); onSave({ personalNotes: text, tags: list }, "Resource notes"); }}>
    <label>Your notes<textarea rows={2} value={text} onChange={event => setText(event.target.value)} placeholder="Only on this device; Canvas is not changed"/></label>
    <label>Tags<input value={tagText} onChange={event => setTagText(event.target.value)} placeholder="Comma separated"/></label>
    <div className="editor-actions"><button type="button" className="quiet-action" onClick={() => onSave({ bookmarked: !bookmarked }, "Bookmark")}>{bookmarked ? <BookmarkCheck size={13}/> : <Bookmark size={13}/>} {bookmarked ? "Bookmarked" : "Bookmark"}</button><button type="submit" className="primary-action"><Save size={13}/> Save notes</button></div>
  </form>;
}
