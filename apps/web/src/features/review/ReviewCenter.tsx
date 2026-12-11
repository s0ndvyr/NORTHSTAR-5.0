import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ClipboardCheck, Plus, Save, Trash2 } from "lucide-react";
import { dateLabel, useAcademic } from "../academic-context";

const IGNORED = new Set(["about","after","again","also","been","being","could","does","each","from","have","into","just","more","most","other","over","same","should","some","such","than","that","their","there","these","they","this","those","through","under","very","what","when","where","which","while","with","would","your"]);

/** A local, deterministic first-pass writing check (no AI, nothing sent anywhere). */
export function analyseDraft(draft: string) {
  const words = draft.trim().split(/\s+/).filter(Boolean);
  const sentences = draft.split(/[.!?]+/).map(sentence => sentence.trim()).filter(Boolean);
  const longSentences = sentences.filter(sentence => sentence.split(/\s+/).length > 32);
  const counts = new Map<string, number>();
  for (const word of words) { const normalized = word.toLowerCase().replace(/[^a-z']/g, ""); if (normalized.length > 4 && !IGNORED.has(normalized)) counts.set(normalized, (counts.get(normalized) ?? 0) + 1); }
  const repeated = [...counts.entries()].filter(([, count]) => count >= 4).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const citations = (draft.match(/\([A-Z][^)]*,\s*\d{4}\)|\[\d+\]/g) ?? []).length;
  const flags: string[] = [];
  if (words.length < 250) flags.push("Short draft: expand the reasoning and evidence where the assignment requires it.");
  if (longSentences.length) flags.push(longSentences.length + " sentence(s) exceed 32 words. Consider splitting complex ideas.");
  if (repeated.length) flags.push("Repeated terms: " + repeated.map(([word]) => word).join(", ") + ". Check for unnecessary repetition.");
  if (citations === 0) flags.push("No common author-date or numbered citation markers detected. Verify the required citation style manually.");
  return { wordCount: words.length, sentenceCount: sentences.length, averageSentence: sentences.length ? Math.round(words.length / sentences.length) : 0, longSentences: longSentences.length, repeated, citations, flags };
}

const newId = () => "draft-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2));

/** Review Center behaviour (5.0.6.1 extraction; unchanged logic, including the 0.9 s autosave). */
export function useReviewCenterModel() {
  const { view: snapshot, actions } = useAcademic();
  const drafts = snapshot.writingDrafts ?? [];
  const [searchParams] = useSearchParams();
  const requestedAssignmentId = searchParams.get("assignmentId") ?? "";
  const [activeDraftId, setActiveDraftId] = useState<string | undefined>(drafts[0]?.id);
  const activeDraft = drafts.find(item => item.id === activeDraftId);
  const [draftTitle, setDraftTitle] = useState(activeDraft?.title ?? "Untitled draft");
  const [draft, setDraft] = useState(activeDraft?.body ?? "");
  const [assignmentId, setAssignmentId] = useState(activeDraft?.assignmentId ?? "");
  const [reviewed, setReviewed] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (requestedAssignmentId && snapshot.assignments.some(item => item.id === requestedAssignmentId)) { setActiveDraftId(undefined); setDraftTitle("Assignment draft"); setDraft(""); setAssignmentId(requestedAssignmentId); setReviewed(false); setDirty(false); setSaveMessage("New coursework draft · not saved yet"); } }, [requestedAssignmentId]);
  const analysis = useMemo(() => analyseDraft(draft), [draft]);
  const signal = analysis.flags.length >= 3 ? "Review recommended" : analysis.flags.length ? "A few checks" : "Clear initial pass";
  const draftRisk = analysis.flags.length >= 3 ? "High" : analysis.flags.length ? "Moderate" : "Low";
  const beginNew = () => { setActiveDraftId(newId()); setDraftTitle("Untitled draft"); setDraft(""); setAssignmentId(""); setReviewed(false); setDirty(false); setSaveMessage("New draft · not saved yet"); };
  const openDraft = (id: string) => { const selected = drafts.find(item => item.id === id); if (!selected) return; setActiveDraftId(selected.id); setDraftTitle(selected.title); setDraft(selected.body); setAssignmentId(selected.assignmentId ?? ""); setReviewed(false); setDirty(false); setSaveMessage("Saved " + dateLabel(selected.savedAt)); };
  const save = () => { const id = activeDraftId ?? newId(); actions.saveDraft({ id, title: draftTitle, body: draft, assignmentId: assignmentId || undefined }); setActiveDraftId(id); setDirty(false); setSaveMessage("Saved to this browser"); };
  useEffect(() => { if (!dirty || !draftTitle.trim() || !draft.trim()) return; const timeout = window.setTimeout(() => { const id = activeDraftId ?? newId(); actions.saveDraft({ id, title: draftTitle, body: draft, assignmentId: assignmentId || undefined }); setActiveDraftId(id); setDirty(false); setSaveMessage("Auto-saved to this browser"); }, 900); return () => window.clearTimeout(timeout); }, [dirty, draftTitle, draft, assignmentId, activeDraftId, actions.saveDraft]);
  const remove = () => { if (!activeDraftId || !activeDraft) return; if (!window.confirm("Delete this saved writing draft from this browser?")) return; actions.deleteDraft(activeDraftId); const next = drafts.find(item => item.id !== activeDraftId); if (next) openDraft(next.id); else beginNew(); setSaveMessage("Draft deleted"); };
  const edit = (patch: { title?: string; body?: string; assignmentId?: string }) => {
    if (patch.title !== undefined) setDraftTitle(patch.title);
    if (patch.body !== undefined) { setDraft(patch.body); setReviewed(false); }
    if (patch.assignmentId !== undefined) setAssignmentId(patch.assignmentId);
    setDirty(true); setSaveMessage("Unsaved changes");
  };
  return { snapshot, drafts, activeDraftId, activeDraft, draftTitle, draft, assignmentId, reviewed, setReviewed, saveMessage, analysis, signal, draftRisk, beginNew, openDraft, save, remove, edit };
}

export function ReviewCenterPage() {
  const m = useReviewCenterModel();
  const { snapshot, analysis, reviewed } = m;
  return <div className="content workspace-page">
    <div className="page-intro page-intro-row"><div><div className="eyebrow"><i/> WRITING & QUALITY</div><h1>Review Center<em>.</em></h1><p>Keep working drafts in one place and run a private first-pass writing check before you submit or share.</p></div><button className="primary-action" onClick={m.beginNew}><Plus size={15}/> New draft</button></div>
    <div className="review-disclaimer">LOCAL ONLY · Drafts are saved in this browser’s storage. They are not encrypted, uploaded, AI-reviewed, plagiarism-checked, or source-verified.</div>
    <div className="review-layout">
      <section className="panel review-editor">
        <div className="panel-head"><div><span className="eyebrow">DRAFT WORKSPACE</span><h3>{m.draftTitle || "Untitled draft"}</h3></div><span className="draft-count">{analysis.wordCount} words</span></div>
        <div className="draft-metadata"><label>Draft title<input value={m.draftTitle} maxLength={120} onChange={event=>m.edit({title:event.target.value})} placeholder="Give this draft a name"/></label><label>Related assignment<select value={m.assignmentId} onChange={event=>m.edit({assignmentId:event.target.value})}><option value="">Independent writing</option>{snapshot.assignments.map(item=><option key={item.id} value={item.id}>{snapshot.courses.find(course=>course.id===item.courseId)?.code} · {item.title}</option>)}</select></label></div>
        <label className="review-label" htmlFor="northstar-draft">Your writing</label><textarea id="northstar-draft" rows={14} value={m.draft} onChange={event=>m.edit({body:event.target.value})} placeholder="Write or paste your draft here. Save it to keep working across sessions."/>
        <div className="review-actions"><span>{m.saveMessage || "Not saved yet"}</span><div><button className="quiet-action" type="button" disabled={!m.activeDraftId||!m.activeDraft} onClick={m.remove}><Trash2 size={13}/> Delete</button><button className="primary-action" type="button" disabled={!m.draftTitle.trim()||!m.draft.trim()} onClick={m.save}><Save size={14}/> Save draft</button><button className="quiet-action" type="button" disabled={!m.draft.trim()} onClick={()=>m.setReviewed(true)}><ClipboardCheck size={14}/> Review</button></div></div>
      </section>
      <aside className="review-side">
        <section className="panel saved-drafts"><div className="panel-head"><div><span className="eyebrow">YOUR WRITING</span><h3>Saved drafts</h3></div><span>{m.drafts.length}</span></div>{m.drafts.length?m.drafts.map(item=><button key={item.id} className={"saved-draft"+(item.id===m.activeDraftId?" active":"")} onClick={()=>m.openDraft(item.id)}><span><b>{item.title}</b><small>{item.assignmentId?snapshot.assignments.find(a=>a.id===item.assignmentId)?.title??"Coursework draft":"Independent draft"}</small></span><small>{dateLabel(item.savedAt)}</small></button>):<div className="draft-empty">Saved writing will appear here. Drafts stay local to this browser.</div>}</section>
        <section className="panel review-summary"><span className="eyebrow">REVIEW SIGNAL</span><h3>{reviewed?m.signal:"Ready when you are"}</h3><p>{reviewed?"Use these checks as prompts for your own revision. They do not grade the draft.":"Run a local review to see structural signals and revision prompts."}</p><div className="draft-risk-row"><span>Draft-structure risk</span><b className={reviewed?"risk-"+m.draftRisk.toLowerCase():"risk-unchecked"}>{reviewed?m.draftRisk:"Not checked"}</b></div>{reviewed&&<><div className="review-metrics"><div><strong>{analysis.wordCount}</strong><small>Words</small></div><div><strong>{analysis.sentenceCount}</strong><small>Sentences</small></div><div><strong>{analysis.averageSentence}</strong><small>Avg. words / sentence</small></div></div><div className="review-flags">{analysis.flags.length?analysis.flags.map((flag,index)=><div key={index}><i/>{flag}</div>):<div><i/>No basic structure flags found. Continue with a substantive human review.</div>}</div></>}</section>
      </aside>
    </div>
  </div>;
}
