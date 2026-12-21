import { lazy } from "react";

/**
 * Screens loaded on demand (5.0.7, owner decision D-507-02; audit D-4). The dashboard, Assignments and Courses list ship
 * with the app; every screen below is its own file, fetched when first opened. The build lists every such file in
 * index.html with an inert rel so the service worker precaches them and NORTHSTAR keeps working offline
 * (vite.config.ts, northstarOnDemandAssets).
 */
export const CalendarWorkspace = lazy(() => import("./workspaces/CalendarWorkspace").then(module => ({ default: module.CalendarWorkspace })));
export const ResourceLibraryWorkspace = lazy(() => import("./workspaces/ResourceLibraryWorkspace").then(module => ({ default: module.ResourceLibraryWorkspace })));
export const StudyLabPage = lazy(() => import("./features/study/StudyLabView").then(module => ({ default: module.StudyLabPage })));
export const GradebookPage = lazy(() => import("./features/grades/Gradebook").then(module => ({ default: module.GradebookPage })));
export const ReviewCenterPage = lazy(() => import("./features/review/ReviewCenter").then(module => ({ default: module.ReviewCenterPage })));
export const SettingsPage = lazy(() => import("./features/settings/SettingsPage").then(module => ({ default: module.SettingsPage })));
export const DeveloperConsole = lazy(() => import("./diagnostics/DeveloperConsole").then(module => ({ default: module.DeveloperConsole })));
export const AIWorkspace = lazy(() => import("./workspaces/AIWorkspace").then(module => ({ default: module.AIWorkspace })));
export const PlannerPage = lazy(() => import("./features/planner/PlannerPage").then(module => ({ default: module.PlannerPage })));
export const SchedulePage = lazy(() => import("./features/schedule/SchedulePage").then(module => ({ default: module.SchedulePage })));
export const CourseWorkspaceRoute = lazy(() => import("./features/courses/CourseWorkspace").then(module => ({ default: module.CourseWorkspaceRoute })));

/** Shown for the moment a screen's file is loading (from the service worker cache, usually a few milliseconds). */
export function ScreenLoading() {
  return <div className="content screen-loading" role="status" aria-live="polite"><span className="eyebrow">LOADING</span></div>;
}
