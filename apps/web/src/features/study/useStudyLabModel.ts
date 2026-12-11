import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import type { SourceRef, StudyCardKind, StudyRating } from "../../domain/academic";
import { buildCourseStudyGuide } from "../../domain/workspace-intelligence";
import { useAcademic } from "../academic-context";

export type StudyMode = "answer" | "learn" | "practice" | "check" | "review";

/** Study Lab behaviour (5.0.6.1 extraction from App.tsx; unchanged logic). */
export function useStudyLabModel() {
  const { view: snapshot, actions } = useAcademic();
  const cards = snapshot.studyCards ?? [];
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  // 5.0.3: "Create a study item from this" in the library opens the editor with that source selected. Read once, as
  // initial state (an effect that rewrote the URL would also run in the outgoing route during the page transition).
  const [studyParams] = useSearchParams();
  const requestedSource = (snapshot.resources ?? []).find(item => item.id === studyParams.get("source"));
  const [showEditor, setShowEditor] = useState(Boolean(requestedSource));
  const [mode, setMode] = useState<StudyMode>(requestedSource ? "review" : "practice");
  const [courseId, setCourseId] = useState(requestedSource?.courseId ?? snapshot.courses[0]?.id ?? "");
  const [guideCourseId, setGuideCourseId] = useState(snapshot.courses[0]?.id ?? "");
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [kind, setKind] = useState<StudyCardKind>("flashcard");
  const [sourceKey, setSourceKey] = useState(requestedSource ? "resource:" + requestedSource.id : "");
  // Canvas resources arrive once the provider store has loaded: open the editor when the requested source appears.
  const sourceParam = studyParams.get("source");
  const consumedSource = useRef<string | null>(requestedSource ? requestedSource.id : null);
  useEffect(() => { if (!sourceParam || consumedSource.current === sourceParam) return; const resource = (snapshot.resources ?? []).find(item => item.id === sourceParam); if (!resource) return; consumedSource.current = sourceParam; setMode("review"); setShowEditor(true); setCourseId(resource.courseId); setSourceKey("resource:" + resource.id); }, [sourceParam, snapshot.resources]);
  const sourceOptions = [...(snapshot.resources ?? []).filter(item => item.courseId === courseId).map(item => ({ key: "resource:" + item.id, ref: { type: "resource" as const, id: item.id, title: item.title }, label: "Resource · " + item.title })), ...snapshot.assignments.filter(item => item.courseId === courseId).map(item => ({ key: "assignment:" + item.id, ref: { type: "assignment" as const, id: item.id, title: item.title }, label: "Assignment · " + item.title }))];
  const sourceText = (card: { sourceRefs?: SourceRef[] }) => (card.sourceRefs ?? []).map(ref => { const live = ref.type === "resource" ? (snapshot.resources ?? []).some(item => item.id === ref.id) : ref.type === "assignment" ? snapshot.assignments.some(item => item.id === ref.id) : true; return ref.title + (live ? "" : " (no longer available)"); }).join(" · ");
  const guide = useMemo(() => buildCourseStudyGuide(snapshot, guideCourseId), [snapshot, guideCourseId]);
  const exportGuide = () => { if (!guide) return; const content = ["NORTHSTAR STUDY GUIDE", guide.courseCode + " — " + guide.courseName, "Instructor: " + guide.instructor, "Course progress: " + guide.progress + "%", "", ...guide.sections.flatMap(section => [section.title.toUpperCase(), ...section.items.map(item => "• " + item), ""])].join("\n"); const blob = new Blob([content], { type: "text/plain;charset=utf-8" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "northstar-study-guide-" + guide.courseCode.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".txt"; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url); };
  const dueCount = cards.filter(item => Date.parse(item.nextReviewAt) <= Date.now()).length;
  const courseCards = cards.filter(item => item.courseId === courseId);
  const dueCourseCards = courseCards.filter(item => Date.parse(item.nextReviewAt) <= Date.now());
  const practiceCards = dueCourseCards.length ? dueCourseCards : courseCards;
  const card = practiceCards[Math.min(index, Math.max(0, practiceCards.length - 1))];
  useEffect(() => { if (index >= practiceCards.length) setIndex(Math.max(0, practiceCards.length - 1)); setRevealed(false); }, [practiceCards.length, index, courseId]);
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const ref = sourceOptions.find(item => item.key === sourceKey)?.ref; actions.createStudyCard({ courseId, prompt, answer, kind, sourceRefs: ref ? [ref] : undefined }); setPrompt(""); setAnswer(""); setSourceKey(""); setShowEditor(false); };
  const rate = (rating: StudyRating) => { if (!card) return; actions.rateStudyCard(card.id, rating); setRevealed(false); setIndex(current => practiceCards.length ? ((current + 1) % practiceCards.length) : 0); };
  return {
    snapshot, cards, index, setIndex, revealed, setRevealed, showEditor, setShowEditor, mode, setMode, courseId, setCourseId, guideCourseId, setGuideCourseId,
    prompt, setPrompt, answer, setAnswer, kind, setKind, sourceKey, setSourceKey, sourceOptions, sourceText, guide, exportGuide,
    dueCount, dueCourseCards, practiceCards, card, submit, rate, rateCard: actions.rateStudyCard, remove: actions.deleteStudyCard,
  };
}
