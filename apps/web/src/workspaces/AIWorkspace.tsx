import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { NavLink } from "react-router-dom";
import { RefreshCw, Send, Sparkles } from "lucide-react";
import type { AcademicSnapshot } from "../domain/academic";
import { describeAiAvailability, historyFor, type AiTask } from "../domain/ai-contract";
import { afterRequest, contextCategories, DEFAULT_AI_PERMISSIONS, selectAiContext, serializeContext, type AiContextPermissions, type AiSource } from "../domain/ai-privacy";
import { createBffClient, type AiAvailability } from "../domain/provider-transport";
import { useProjectionIndex } from "../provider/useProviderStore";

/**
 * AI Workspace (5.0.5, Addendum §5, §7–§9). A client of the NORTHSTAR server's AI routes and nothing else: no simulated
 * output. It shows the server's own availability report, what will be shared before anything is sent, and each answer
 * as plain text with its numbered sources. Answers are never rendered as HTML and never executed.
 */
const TASKS: { id: AiTask; label: string }[] = [
  { id: "ask", label: "Ask a question" },
  { id: "explain", label: "Explain a topic with a worked example" },
  { id: "practice", label: "Personal practice questions (ungraded)" },
  { id: "study-guide", label: "Study guide" },
];

interface Turn { question: string; task: AiTask; sources: AiSource[]; answer?: string; meta?: string; error?: string }

const sourceLine = (source: AiSource) => "[" + source.ref + "] " + source.kind + " · " + source.label + " (" + source.provenance + ", " + source.freshness + ")";

export function AIWorkspace({ snapshot }: { snapshot: AcademicSnapshot }) {
  const client = useMemo(() => createBffClient(), []);
  const index = useProjectionIndex();
  const [availability, setAvailability] = useState<AiAvailability | null>(null);
  const [permissions, setPermissions] = useState<AiContextPermissions>(DEFAULT_AI_PERMISSIONS);
  const [task, setTask] = useState<AiTask>("ask");
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => { setAvailability(null); setAvailability(await client.aiStatus()); }, [client]);
  useEffect(() => { void check(); }, [check]);

  const state = describeAiAvailability(availability);
  const courseIds = permissions.courseIds.filter(id => snapshot.courses.some(course => course.id === id));
  const effective = { ...permissions, courseIds };
  const shared = useMemo(() => serializeContext(selectAiContext(snapshot, index, effective)), [snapshot, index, effective.courseIds.join(), effective.includeAssignments, effective.includeEvents, effective.includeGrades, effective.includeNotes]);
  const set = (change: Partial<AiContextPermissions>) => setPermissions(current => ({ ...current, ...change }));
  const toggleCourse = (id: string, on: boolean) => set({ courseIds: on ? [...courseIds, id] : courseIds.filter(item => item !== id) });

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = question.trim();
    if (!state.live || busy || !text) return;
    setBusy(true);
    const result = await client.aiRespond({ task, question: text, context: shared.text, history: historyFor(turns) });
    const turn: Turn = { question: text, task, sources: shared.sources };
    if (result.ok) {
      turn.answer = result.answer.text;
      turn.meta = result.answer.model + " · " + result.answer.neurons.charged.toFixed(1) + " Neurons";
      setQuestion("");
    } else turn.error = result.message;
    setTurns(current => [...current, turn]);
    // Grades and personal notes are per use: they switch off after every request (Addendum §7).
    setPermissions(afterRequest);
    setBusy(false);
    if (!result.ok && result.reason !== "invalid-request") void check();
  };

  return <div className="content workspace-page">
    <div className="page-intro"><div className="eyebrow"><i/> INTELLIGENT ACADEMIC ASSISTANCE</div><h1>AI Workspace<em>.</em></h1><p>Explanations, study guides and personal practice, grounded in the records you choose to share. NORTHSTAR never uses paid AI, and everything else works without AI.</p></div>
    <section className="panel ai-status" aria-label="AI status">
      <span className={state.live ? "copilot-status on" : "copilot-status"}><i/>{state.live ? "AVAILABLE" : availability ? "UNAVAILABLE" : "CHECKING"}</span>
      <h3>{state.title}</h3>
      {state.lines.map(line => <p key={line}>{line}</p>)}
      <div className="ai-row">{state.signIn && <NavLink className="primary-action" to="/integrations/canvas">Go to server sign-in</NavLink>}<button type="button" className="quiet-action" onClick={() => void check()}><RefreshCw size={13}/> Check again</button></div>
    </section>
    <div className="ai-workspace-grid">
      <form className="panel ai-ask" aria-label="Ask NORTHSTAR AI" onSubmit={send}>
        <div className="panel-head"><div><span className="eyebrow">REQUEST</span><h3>What do you need?</h3></div><Sparkles size={17}/></div>
        <div className="editor-grid">
          <label className="wide">Task<select value={task} onChange={event => setTask(event.target.value as AiTask)}>{TASKS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label className="wide">Your question<textarea rows={3} maxLength={4000} value={question} onChange={event => setQuestion(event.target.value)} placeholder="For example: explain how to balance a redox equation"/></label>
        </div>
        <div className="ai-row"><button type="submit" className="primary-action" disabled={!state.live || busy || !question.trim()}><Send size={13}/> {busy ? "Sending…" : "Send"}</button>{turns.length > 0 && <button type="button" className="quiet-action" onClick={() => setTurns([])}>New conversation</button>}</div>
        {!state.live && <small>Sending is off while AI is unavailable.</small>}
        {task === "practice" && <small>Practice questions are for your own study: ungraded, untimed, never sent to Canvas and not an official assessment.</small>}
        {turns.map((turn, position) => <article className="ai-turn" key={position} aria-label={"Request " + (position + 1)}>
          <b>{turn.question}</b>
          {turn.answer !== undefined ? <><small>AI-GENERATED · check it against your course materials · {turn.meta}</small><p>{turn.answer}</p></> : <p className="form-error" role="alert">{turn.error}</p>}
          {turn.sources.length > 0 && <small>Sources shared: {turn.sources.map(sourceLine).join(" · ")}</small>}
        </article>)}
      </form>
      <section className="panel ai-share" aria-label="Context you share">
        <div className="panel-head"><div><span className="eyebrow">CONTEXT YOU SHARE</span><h3>Nothing is shared until you choose</h3></div></div>
        {snapshot.courses.map(course => <label className="cal-check" key={course.id}><input type="checkbox" checked={courseIds.includes(course.id)} onChange={event => toggleCourse(course.id, event.target.checked)}/>{course.code} {course.name}</label>)}
        {snapshot.courses.length === 0 && <small>No courses in this workspace.</small>}
        <label className="cal-check"><input type="checkbox" disabled={!courseIds.length} checked={permissions.includeAssignments} onChange={event => set({ includeAssignments: event.target.checked, ...(event.target.checked ? {} : { includeNotes: false }) })}/>Assignments (titles, due dates, points, status)</label>
        <label className="cal-check"><input type="checkbox" disabled={!courseIds.length} checked={permissions.includeEvents} onChange={event => set({ includeEvents: event.target.checked })}/>Calendar events</label>
        <label className="cal-check"><input type="checkbox" disabled={!courseIds.length} checked={permissions.includeGrades} onChange={event => set({ includeGrades: event.target.checked })}/>Official grades (this request only)</label>
        <label className="cal-check"><input type="checkbox" disabled={!courseIds.length || !permissions.includeAssignments} checked={permissions.includeNotes} onChange={event => set({ includeNotes: event.target.checked })}/>Personal notes (this request only)</label>
        <div aria-label="Will be sent"><b>Will be sent with your question:</b><ul>{contextCategories(effective).map(item => <li key={item}>{item}</li>)}</ul></div>
        {shared.sources.length > 0 && <details><summary>{shared.sources.length} source{shared.sources.length === 1 ? "" : "s"}{shared.omitted ? " (" + shared.omitted + " left out by the size limit)" : ""}</summary><ul>{shared.sources.map(source => <li key={source.ref}>{sourceLine(source)}</li>)}</ul></details>}
        <small>Never sent: passwords, tokens, cookies or other secrets. Requests go only to this NORTHSTAR server, which keeps no copy of your question, context or answer.</small>
      </section>
    </div>
  </div>;
}
