import { useState } from "react";
import { BookOpenCheck } from "lucide-react";
import type { AcademicSnapshot, StudyCard, StudyRating } from "../domain/academic";
import { buildPracticeSet, PRACTICE_DISCLAIMER, PRACTICE_SIZES, summarizePractice, type SelfMark } from "../domain/practice-check";

/**
 * Study Lab "Self-check" (Addendum §5 ALLOW: personal mock exams, self-assessment, estimated readiness, review of missed
 * items). Untimed and ungraded; the result is never stored and never sent anywhere. Built from the student's own cards.
 */
export function PracticeCheck({ snapshot, onRate }: { snapshot: AcademicSnapshot; onRate: (id: string, rating: StudyRating) => void }) {
  const cards = snapshot.studyCards ?? [];
  const [courseId, setCourseId] = useState("all");
  const [size, setSize] = useState<number>(PRACTICE_SIZES[1]);
  const [set, setSet] = useState<StudyCard[] | null>(null);
  const [position, setPosition] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [marks, setMarks] = useState<Record<string, SelfMark>>({});
  const [scheduled, setScheduled] = useState(false);
  const code = (id: string) => snapshot.courses.find(course => course.id === id)?.code ?? "COURSE";
  const start = (items: StudyCard[]) => { setSet(items); setPosition(0); setRevealed(false); setMarks({}); setScheduled(false); };
  const mark = (value: SelfMark) => { if (!set) return; setMarks(current => ({ ...current, [set[position].id]: value })); setRevealed(false); setPosition(current => current + 1); };
  const available = cards.filter(card => courseId === "all" || card.courseId === courseId).length;

  if (!set) return <section className="panel study-card-panel practice-check" aria-label="Personal practice check">
    <span className="eyebrow">PERSONAL PRACTICE CHECK · UNGRADED · UNTIMED</span>
    <h3>Check yourself before a test</h3>
    <p className="editor-hint">Uses your own study cards, weakest first. There is no timer and no grade; nothing is saved or sent to Canvas.</p>
    <div className="study-guide-toolbar">
      <label>Course<select value={courseId} onChange={event => setCourseId(event.target.value)}><option value="all">All courses</option>{snapshot.courses.map(course => <option key={course.id} value={course.id}>{course.code} — {course.name}</option>)}</select></label>
      <label>Items<select value={size} onChange={event => setSize(Number(event.target.value))}>{PRACTICE_SIZES.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <span>{available} card{available === 1 ? "" : "s"} available</span>
    </div>
    {available ? <button className="primary-action" onClick={() => start(buildPracticeSet(cards, courseId, size))}><BookOpenCheck size={14}/> Start practice check</button> : <div className="empty-state">Create study cards in Review to practise with them here.</div>}
  </section>;

  if (position < set.length) {
    const card = set[position];
    return <section className="panel study-card-panel practice-check" aria-label="Personal practice check">
      <div className="study-card-top"><span className="eyebrow">PERSONAL PRACTICE · UNGRADED</span><span>Item {position + 1} of {set.length}</span></div>
      <div className="flashcard"><span>{revealed ? "ANSWER" : "PROMPT"} · {code(card.courseId)}</span><h2>{revealed ? card.answer : card.prompt}</h2></div>
      <div className="study-rating">{revealed ? <><span>Did you know it?</span><div><button className="rating-good" onClick={() => mark("knew")}>I knew it</button><button className="rating-again" onClick={() => mark("missed")}>I missed it</button></div></> : <div><button className="primary-action" onClick={() => setRevealed(true)}>Show answer</button></div>}</div>
      <div className="study-controls"><button className="quiet-action" onClick={() => setPosition(set.length)}>Finish now</button></div>
    </section>;
  }

  const summary = summarizePractice(set, marks);
  return <section className="panel study-card-panel practice-check" aria-label="Practice check result">
    <span className="eyebrow">PERSONAL PRACTICE RESULT · NOT A GRADE</span>
    <h3>{summary.readiness}</h3>
    <p className="editor-hint">{PRACTICE_DISCLAIMER}{summary.unmarked ? " " + summary.unmarked + " item" + (summary.unmarked === 1 ? " was" : "s were") + " not marked." : ""}</p>
    {summary.recommendation && <p>{summary.recommendation}</p>}
    {summary.missedCards.map(card => <article className="detail-related" key={card.id}><div><b>{card.prompt}</b><small>{code(card.courseId)} · missed</small><p>{card.answer}</p></div></article>)}
    <div className="study-controls">
      {summary.missed > 0 && <button className="quiet-action" disabled={scheduled} onClick={() => { summary.missedCards.forEach(card => onRate(card.id, "again")); setScheduled(true); }}>{scheduled ? "Scheduled for review" : "Schedule missed items for review"}</button>}
      {summary.missed > 0 && <button className="quiet-action" onClick={() => start(summary.missedCards)}>Practise missed items again</button>}
      <button className="primary-action" onClick={() => setSet(null)}>New practice check</button>
    </div>
  </section>;
}
