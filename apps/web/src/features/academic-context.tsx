import { createContext, useContext } from "react";
import type { AcademicSnapshot, PersonalAssignmentStatus, StudyRating } from "../domain/academic";
import type { AssignmentInput, GradeItemInput, StoredSchemaVersion, StudyCardInput, WritingDraftInput } from "../domain/academic-repository";
import type { LocalWorkspace } from "../workspaces/shared";

/**
 * 5.0.6.1 behaviour/presentation boundary (docs/5.0.6/ARCHITECTURE-5.0.6.1.md).
 *
 * The app shell (App.tsx) owns the academic state and its write paths, exactly as before. It publishes them here once,
 * so screens no longer receive a long list of props: a screen's model hook (`useXxxModel`) reads this context, derives
 * what the screen needs and returns handlers; the screen's view only renders. Nothing here is a new source of academic
 * truth: `view` is the never-persisted projection, `local` the stored workspace, and every action is the same repository
 * or provider-overlay call the shell made before.
 */

/** Assignment fields plus the personal target date, which only a v2 workspace can store (O-2). */
export type AssignmentSaveInput = AssignmentInput & { personalTargetAt?: string | null };

export interface AcademicActions {
  setStatus(id: string, status: PersonalAssignmentStatus): void;
  createAssignment(input: AssignmentSaveInput): void;
  updateAssignment(id: string, input: AssignmentSaveInput): void;
  deleteAssignment(id: string): void;
  attachArtifact(assignmentId: string, file: File): void;
  downloadArtifact(id: string): void;
  deleteArtifact(id: string): void;
  artifactMessage: string;
  createStudyCard(input: StudyCardInput): void;
  rateStudyCard(id: string, rating: StudyRating): void;
  deleteStudyCard(id: string): void;
  saveDraft(input: WritingDraftInput): void;
  deleteDraft(id: string): void;
  createGrade(input: GradeItemInput): void;
  updateGrade(id: string, input: GradeItemInput): void;
  deleteGrade(id: string): void;
  importBackup(snapshot: AcademicSnapshot): void;
  resetDemo(): void;
  restored(snapshot: AcademicSnapshot): void;
}

export interface AcademicContextValue {
  /** The projected view every screen shows (local records + provider records, demo hidden by provenance). */
  view: AcademicSnapshot;
  /** The stored local workspace (backups and workspace-kind decisions use it, never the merged view). */
  local: AcademicSnapshot;
  /** `view` limited to courses in active planning (dashboard, notifications, AI context). */
  activePlanning: AcademicSnapshot;
  storedVersion: StoredSchemaVersion | null;
  workspace: LocalWorkspace;
  actions: AcademicActions;
}

export const AcademicContext = createContext<AcademicContextValue | null>(null);

export function useAcademic(): AcademicContextValue {
  const value = useContext(AcademicContext);
  if (!value) throw new Error("useAcademic outside AcademicContext");
  return value;
}

export const dateLabel = (value: string | null) => value === null ? "No due date" : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
export const dueLabel = (value: string | null) => {
  if (value === null) return "No official due date";
  const due = new Date(value); const today = new Date();
  if (due.toDateString() === today.toDateString()) return "Due today";
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  if (due.toDateString() === tomorrow.toDateString()) return "Due tomorrow";
  return dateLabel(value);
};
export const localDateTime = (value?: string | null) => {
  const date = value ? new Date(value) : new Date(Date.now() + 86400000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
