/**
 * Dashboard Studio widget registry (Phase 5.0.4; docs/5.0.4/DASHBOARD-STUDIO-SPECIFICATION.md).
 *
 * A definition describes a widget TYPE: what it shows, which sizes it supports, where its data comes from and which
 * settings each INSTANCE may have. Definitions hold no academic data and no code a user can supply: a "custom" widget
 * is built only from the enumerated building blocks below. Every setting is validated by `sanitizeWidgetConfig`, so a
 * stored, imported or restored layout can never smuggle in an unknown key, an oversize text or an unsafe link.
 */
import { safeExternalUrl } from "./external-links";

export type WidgetSize = "small" | "medium" | "wide" | "large";
export const WIDGET_SIZES: readonly WidgetSize[] = ["small", "medium", "wide", "large"];
export const SIZE_LABELS: Record<WidgetSize, string> = { small: "Small", medium: "Medium", wide: "Wide", large: "Large" };

export type WidgetCategory = "academic" | "calendar" | "tasks" | "visual" | "text" | "lists" | "time" | "custom";
export const WIDGET_CATEGORIES: ReadonlyArray<{ id: WidgetCategory; label: string }> = [
  { id: "academic", label: "Academic" }, { id: "calendar", label: "Calendar" }, { id: "tasks", label: "Tasks" }, { id: "visual", label: "Visual" },
  { id: "text", label: "Text" }, { id: "lists", label: "Lists" }, { id: "time", label: "Time" }, { id: "custom", label: "Custom" },
];

/** Text limits: the approved maximum text length (20,000 characters, Phase 5.0.1 defaults) for notes; short fields less. */
export const MAX_NOTE_TEXT = 20000;
export const MAX_SHORT_TEXT = 120;
export const MAX_LIST_ITEMS = 50;
export const MAX_ITEM_TEXT = 300;

export type ConfigField =
  | { key: string; label: string; kind: "select"; options: ReadonlyArray<{ value: string; label: string }>; default: string }
  | { key: string; label: string; kind: "course"; allowAll: boolean; default: string }
  | { key: string; label: string; kind: "number"; min: number; max: number; default: number }
  | { key: string; label: string; kind: "toggle"; default: boolean }
  | { key: string; label: string; kind: "text"; maxLength: number; default: string }
  | { key: string; label: string; kind: "textarea"; maxLength: number; default: string }
  | { key: string; label: string; kind: "items"; checkable: boolean; links: boolean; default: ReadonlyArray<ListItem> }
  | { key: string; label: string; kind: "datetime"; default: string };

export interface ListItem { id: string; text: string; done?: boolean; url?: string }

export interface WidgetDefinition {
  type: string;
  name: string;
  description: string;
  category: WidgetCategory;
  sizes: readonly WidgetSize[];
  defaultSize: WidgetSize;
  /** Plain-language data sources, shown in the library ("Assignments: Canvas and yours"). */
  sources: readonly string[];
  fields: readonly ConfigField[];
  /** Several instances may exist on one layout, each configured on its own. */
  multiple: boolean;
}

const course = (allowAll = true, label = "Course"): ConfigField => ({ key: "course", label, kind: "course", allowAll, default: allowAll ? "all" : "" });
const count = (def = 5, max = 12): ConfigField => ({ key: "limit", label: "Items shown", kind: "number", min: 1, max, default: def });
const showSources: ConfigField = { key: "showSources", label: "Show where each item comes from", kind: "toggle", default: true };

const showSeconds: ConfigField = { key: "seconds", label: "Show seconds", kind: "toggle" as const, default: true };
export const WIDGET_DEFINITIONS: readonly WidgetDefinition[] = [
  // ---- Academic -----------------------------------------------------------------------------------------------------
  { type: "course-overview", name: "Course Overview", description: "Your active courses at a glance, with derived progress and open work.", category: "academic", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Courses: Canvas and yours", "Progress: derived from assignments (not a grade)"], multiple: true,
    fields: [{ key: "scope", label: "Courses", kind: "select", options: [{ value: "active", label: "Active courses" }, { value: "all", label: "All courses, including archived" }], default: "active" }, { key: "showProgress", label: "Show progress", kind: "toggle", default: true }] },
  { type: "course-progress", name: "Progress Ring", description: "Share of coursework finished for planning, for one course or all active courses.", category: "academic", sizes: ["small", "medium"], defaultSize: "medium", sources: ["Assignments: official status and your completions"], multiple: true, fields: [course()] },
  { type: "course-info", name: "Course Card", description: "One course: instructor, term, your label and goals, next class and next deadline.", category: "academic", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Course: Canvas or yours", "Calendar and assignments"], multiple: true, fields: [course(false)] },
  { type: "grades", name: "Recorded Scores", description: "Points recorded per course. Canvas's official course grade is shown when Canvas makes it visible.", category: "academic", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Grade records: Canvas, demo and yours", "Official course grade: Canvas only"], multiple: true, fields: [course()] },
  { type: "workload", name: "Workload", description: "Estimated time for open work over the coming days, from your estimates.", category: "academic", sizes: ["medium", "wide", "large"], defaultSize: "wide", sources: ["Assignments and your time estimates"], multiple: false,
    fields: [{ key: "days", label: "Days ahead", kind: "number", min: 3, max: 14, default: 7 }] },
  { type: "coursework-status", name: "Coursework Status", description: "Submitted or graded, completed by you, overdue or missing, and upcoming — always counted separately.", category: "academic", sizes: ["wide", "large"], defaultSize: "wide", sources: ["Assignments: official status and your completions"], multiple: false, fields: [] },

  { type: "missing-work", name: "Missing Work", description: "Missing and overdue work in your current marking period, counted separately, with the courses it comes from.", category: "academic", sizes: ["medium", "wide", "large"], defaultSize: "wide", sources: ["Assignments: Canvas missing flags, your marks and due dates"], multiple: true,
    fields: [{ key: "scope", label: "Period", kind: "select", options: [{ value: "period", label: "Current marking period" }, { value: "current", label: "All current work" }], default: "period" }, course(), count(5)] },
  { type: "marking-period", name: "Marking Period", description: "Your current marking period: its dates, how far along it is, days left and when the next one starts.", category: "time", sizes: ["small", "medium", "wide"], defaultSize: "medium", sources: ["Your academic calendar (Settings)"], multiple: false, fields: [] },

  // ---- Calendar -----------------------------------------------------------------------------------------------------
  { type: "schedule", name: "Upcoming Schedule", description: "Classes, study blocks, office hours, exams and deadlines coming up.", category: "calendar", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Calendar: your events, Canvas events, assignment deadlines"], multiple: true,
    fields: [{ key: "range", label: "Time range", kind: "select", options: [{ value: "today", label: "Today" }, { value: "two-days", label: "Today and tomorrow" }, { value: "week", label: "Next 7 days" }], default: "two-days" }, { key: "deadlines", label: "Include assignment deadlines", kind: "toggle", default: true }, count(5), showSources] },
  { type: "week", name: "Week at a Glance", description: "The next seven days with every item counted, most important first.", category: "calendar", sizes: ["wide", "large"], defaultSize: "wide", sources: ["Calendar"], multiple: true, fields: [course()] },
  { type: "month", name: "Mini Calendar", description: "This month with a dot for each day that has items.", category: "calendar", sizes: ["medium", "large"], defaultSize: "medium", sources: ["Calendar"], multiple: false, fields: [] },
  { type: "deadlines", name: "Deadlines", description: "Official due dates in order; your targets shown beside them, never instead.", category: "calendar", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Assignments: official due dates", "Your targets"], multiple: true, fields: [course(), count(6), showSources] },

  // ---- Tasks --------------------------------------------------------------------------------------------------------
  { type: "priorities", name: "Priority Queue", description: "Missing, overdue, due today and high-priority work first.", category: "tasks", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Assignments: Canvas and yours"], multiple: true, fields: [course(), count(5)] },
  { type: "upcoming-work", name: "Upcoming Work", description: "Open assignments by due date.", category: "tasks", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Assignments: Canvas and yours"], multiple: true, fields: [course(), count(6), showSources] },
  { type: "checklist", name: "Personal Checklist", description: "Your own to-do list, kept with this dashboard. Not a Canvas assignment.", category: "tasks", sizes: ["small", "medium", "wide", "large"], defaultSize: "medium", sources: ["Yours: stored on this device"], multiple: true,
    fields: [{ key: "title", label: "Title", kind: "text", maxLength: MAX_SHORT_TEXT, default: "My checklist" }, { key: "items", label: "Items", kind: "items", checkable: true, links: false, default: [] }] },
  { type: "study-queue", name: "Study Queue", description: "Study items due for review in Study Lab.", category: "tasks", sizes: ["small", "medium"], defaultSize: "small", sources: ["Study Lab: your study items"], multiple: true, fields: [course(), count(4)] },

  // ---- Visual -------------------------------------------------------------------------------------------------------
  { type: "progress-chart", name: "Progress Bars", description: "Derived progress for each active course, side by side.", category: "visual", sizes: ["medium", "wide", "large"], defaultSize: "wide", sources: ["Assignments (progress is not a grade)"], multiple: false, fields: [] },
  { type: "deadline-chart", name: "Academic Overview", description: "Deadlines and events per day over the next one or two weeks.", category: "visual", sizes: ["wide", "large"], defaultSize: "wide", sources: ["Calendar"], multiple: true,
    fields: [{ key: "days", label: "Days", kind: "select", options: [{ value: "7", label: "7 days" }, { value: "14", label: "14 days" }], default: "7" }, course()] },
  { type: "status-ring", name: "Status Breakdown", description: "Open, needing attention and finished work.", category: "visual", sizes: ["small", "medium"], defaultSize: "small", sources: ["Assignments"], multiple: true, fields: [course()] },

  // ---- Text ---------------------------------------------------------------------------------------------------------
  { type: "note", name: "Note", description: "Personal notes or quick information.", category: "text", sizes: ["small", "medium", "wide", "large"], defaultSize: "medium", sources: ["Yours: stored on this device"], multiple: true,
    fields: [{ key: "title", label: "Title", kind: "text", maxLength: MAX_SHORT_TEXT, default: "Note" }, { key: "text", label: "Text", kind: "textarea", maxLength: MAX_NOTE_TEXT, default: "" }] },
  { type: "message", name: "Dashboard Message", description: "A short message or heading for this layout.", category: "text", sizes: ["wide", "large"], defaultSize: "wide", sources: ["Yours"], multiple: true,
    fields: [{ key: "text", label: "Message", kind: "text", maxLength: 240, default: "Focus on what matters this week." }, { key: "tone", label: "Style", kind: "select", options: [{ value: "calm", label: "Calm" }, { value: "accent", label: "Accent" }], default: "calm" }] },

  // ---- Lists --------------------------------------------------------------------------------------------------------
  { type: "custom-list", name: "Custom List", description: "Any list you like; items may link to an https:// page.", category: "lists", sizes: ["small", "medium", "wide", "large"], defaultSize: "medium", sources: ["Yours: stored on this device"], multiple: true,
    fields: [{ key: "title", label: "Title", kind: "text", maxLength: MAX_SHORT_TEXT, default: "My list" }, { key: "items", label: "Items", kind: "items", checkable: false, links: true, default: [] }] },
  { type: "resources", name: "Resources", description: "Course materials and your references.", category: "lists", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Resources: Canvas pages, files and links; yours"], multiple: true, fields: [course(), count(6), showSources] },
  { type: "reminders", name: "Reminders", description: "Reminder events and events whose reminder time has come.", category: "lists", sizes: ["small", "medium"], defaultSize: "small", sources: ["Calendar"], multiple: false, fields: [count(4)] },
  { type: "quick-links", name: "Quick Links", description: "Shortcuts to NORTHSTAR workspaces and your courses in Canvas.", category: "lists", sizes: ["small", "medium"], defaultSize: "small", sources: ["NORTHSTAR", "Canvas course pages (links only)"], multiple: false, fields: [] },

  // ---- Time ---------------------------------------------------------------------------------------------------------
  { type: "countdown", name: "Countdown", description: "Days until the next exam, the next deadline, or a date you choose.", category: "time", sizes: ["small", "medium"], defaultSize: "small", sources: ["Calendar and assignments, or your date"], multiple: true,
    fields: [{ key: "target", label: "Count down to", kind: "select", options: [{ value: "next-exam", label: "Next exam" }, { value: "next-deadline", label: "Next deadline" }, { value: "term-end", label: "End of term" }, { value: "custom", label: "A date I choose" }], default: "next-deadline" },
      { key: "label", label: "Label (for your date)", kind: "text", maxLength: MAX_SHORT_TEXT, default: "" }, { key: "date", label: "Your date", kind: "datetime", default: "" }, course()] },
  { type: "milestones", name: "Milestones", description: "Upcoming exams, heavy deadline days and the end of term.", category: "time", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Calendar, assignments and term dates"], multiple: false, fields: [count(5)] },
  { type: "today", name: "Today", description: "Today's date, your time zone and how far through the term you are.", category: "time", sizes: ["small", "medium"], defaultSize: "small", sources: ["Term dates"], multiple: false, fields: [] },

  // ---- Custom (no-code) -----------------------------------------------------------------------------------------------
  { type: "custom-metric", name: "Custom Metric", description: "Build your own count or list from approved building blocks — no code.", category: "custom", sizes: ["small", "medium"], defaultSize: "small", sources: ["Whichever source you choose"], multiple: true,
    fields: [{ key: "title", label: "Title", kind: "text", maxLength: MAX_SHORT_TEXT, default: "My metric" },
      { key: "source", label: "Count", kind: "select", options: [{ value: "open-work", label: "Open assignments" }, { value: "attention", label: "Work needing attention" }, { value: "deadlines", label: "Deadlines in the time window" }, { value: "events", label: "Events in the time window" }, { value: "study-due", label: "Study items due" }, { value: "resources", label: "Resources" }], default: "deadlines" },
      { key: "window", label: "Time window", kind: "select", options: [{ value: "1", label: "Today" }, { value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "30", label: "30 days" }], default: "7" },
      course(), { key: "display", label: "Show as", kind: "select", options: [{ value: "number", label: "A number" }, { value: "list", label: "A short list" }], default: "number" }] },
  { type: "services", name: "Connections & AI", description: "Which workspace is open, the Canvas connection and whether AI is available, as reported, never assumed. Links to the personal self-check.", category: "custom", sizes: ["medium", "wide"], defaultSize: "medium", sources: ["This browser and this NORTHSTAR server's own reports"], multiple: false, fields: [] },
  { type: "device", name: "This Device", description: "Battery where the browser shares it, connection, Home Screen or browser, and storage used — only real readings. iPadOS does not give web apps battery health.", category: "custom", sizes: ["small", "medium", "wide"], defaultSize: "medium", sources: ["This device, through the browser (nothing is stored or sent)"], multiple: false, fields: [] },
  { type: "exam-prep", name: "Exam Readiness", description: "Upcoming exams with a countdown and how much of that course's study material you have reviewed.", category: "custom", sizes: ["medium", "wide", "large"], defaultSize: "wide", sources: ["Calendar exams", "Study Lab: your review activity"], multiple: false, fields: [count(3, 6)] },

  // ---- 5.0.7 school schedule, planner and academic intelligence (docs/5.0.7/DASHBOARD-5.0.7.md) ----------------------------
  { type: "class-now", name: "Current Class", description: "The class you are in now: teacher, room, times, progress and time left; the next class between periods.", category: "time", sizes: ["small", "medium", "wide"], defaultSize: "medium", sources: ["Your school schedule"], multiple: false, fields: [showSeconds] },
  { type: "class-next", name: "Next Class", description: "Your next class today with its room and how long until it starts.", category: "time", sizes: ["small", "medium"], defaultSize: "small", sources: ["Your school schedule"], multiple: false, fields: [showSeconds] },
  { type: "school-today", name: "Today’s Schedule", description: "Today’s periods in order, with the one you are in highlighted.", category: "calendar", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Your school schedule"], multiple: false, fields: [{ key: "passing", label: "Show passing periods", kind: "toggle", default: false }] },
  { type: "timetable", name: "Weekly Timetable", description: "The next school days side by side, each with its rotation day and periods.", category: "calendar", sizes: ["wide", "large"], defaultSize: "wide", sources: ["Your school schedule"], multiple: false, fields: [{ key: "days", label: "School days shown", kind: "number", min: 2, max: 7, default: 5 }] },
  { type: "ab-day", name: "A/B Day", description: "Today’s rotation day, tomorrow’s and any special schedule.", category: "time", sizes: ["small", "medium"], defaultSize: "small", sources: ["Your school schedule"], multiple: false, fields: [] },
  { type: "school-countdown", name: "School Countdown", description: "Time until your next class, lunch or dismissal, to the second.", category: "time", sizes: ["small", "medium"], defaultSize: "small", sources: ["Your school schedule"], multiple: true,
    fields: [{ key: "target", label: "Count down to", kind: "select", options: [{ value: "next", label: "Next class" }, { value: "lunch", label: "Lunch" }, { value: "dismissal", label: "Dismissal" }], default: "dismissal" }, showSeconds] },
  { type: "school-progress", name: "School Day Progress", description: "How far through today’s school day you are.", category: "time", sizes: ["small", "medium"], defaultSize: "small", sources: ["Your school schedule"], multiple: false, fields: [] },
  { type: "daily-plan", name: "Daily Plan", description: "Today’s classes, what is due and your own tasks, with a link to the full plan.", category: "tasks", sizes: ["medium", "wide", "large"], defaultSize: "medium", sources: ["Your school schedule", "Assignments: Canvas and yours", "Your planner"], multiple: false, fields: [] },
  { type: "planner-tasks", name: "Tasks", description: "Your personal tasks: add, tick off and see what is late. Never changes a Canvas assignment.", category: "tasks", sizes: ["small", "medium", "wide"], defaultSize: "medium", sources: ["Your planner"], multiple: false, fields: [{ key: "limit", label: "Items shown", kind: "number", min: 1, max: 12, default: 6 }] },
  { type: "focus-today", name: "Focus", description: "Minutes you focused today and this week, and a quick way to start a focus session.", category: "tasks", sizes: ["small", "medium"], defaultSize: "small", sources: ["Your planner"], multiple: false, fields: [] },
  { type: "workload-forecast", name: "Workload Forecast", description: "How much is due each day ahead, weighted by your own effort estimates: busy and free days at a glance.", category: "visual", sizes: ["medium", "wide", "large"], defaultSize: "wide", sources: ["Assignments: Canvas and yours", "Your effort estimates", "Calendar exams"], multiple: false,
    fields: [{ key: "range", label: "Range", kind: "select", options: [{ value: "7", label: "Next 7 days" }, { value: "14", label: "Next 14 days" }, { value: "period", label: "Rest of the marking period" }], default: "14" }] },
  { type: "grade-goals", name: "Grade Goals", description: "Your target for each course beside Canvas’s official score, and the scenario you would need. Scenarios are estimates.", category: "academic", sizes: ["medium", "wide", "large"], defaultSize: "wide", sources: ["Canvas grades", "Your grade targets"], multiple: false, fields: [] },
];

const BY_TYPE = new Map(WIDGET_DEFINITIONS.map(definition => [definition.type, definition]));
export function widgetDefinition(type: string): WidgetDefinition | undefined { return BY_TYPE.get(type); }

/** Library search over name, description, category and sources (case- and accent-insensitive). */
export function searchWidgets(query: string, category?: WidgetCategory | "all"): WidgetDefinition[] {
  const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  return WIDGET_DEFINITIONS.filter(definition => (!category || category === "all" || definition.category === category)
    && words.every(word => fold([definition.name, definition.description, definition.category, ...definition.sources].join(" ")).includes(word)));
}

export function defaultConfig(definition: WidgetDefinition): Record<string, unknown> {
  return Object.fromEntries(definition.fields.map(field => [field.key, field.kind === "items" ? [...field.default] : field.default]));
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const isIsoOrEmpty = (value: unknown) => value === "" || (typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value)));

/**
 * Keeps only known settings with valid values; anything else falls back to the default. Untrusted input (stored,
 * imported or restored layouts) goes through here before it reaches a widget.
 */
export function sanitizeWidgetConfig(definition: WidgetDefinition, raw: unknown): Record<string, unknown> {
  const input = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const out: Record<string, unknown> = {};
  for (const field of definition.fields) {
    const value = input[field.key];
    switch (field.kind) {
      case "select": out[field.key] = field.options.some(option => option.value === value) ? value : field.default; break;
      case "course": {
        const ok = typeof value === "string" && (value === "all" ? field.allowAll : value === "" ? !field.allowAll : ID.test(value) || /^ns-[a-z]+-[a-z0-9]+$/.test(value));
        // A well-formed id of a course that is not present now is kept (it may be temporarily unavailable); the widget says so.
        out[field.key] = ok ? value : field.default;
        break;
      }
      case "number": out[field.key] = typeof value === "number" && Number.isInteger(value) && value >= field.min && value <= field.max ? value : field.default; break;
      case "toggle": out[field.key] = typeof value === "boolean" ? value : field.default; break;
      case "text": case "textarea": out[field.key] = typeof value === "string" ? value.slice(0, field.maxLength) : field.default; break;
      case "datetime": out[field.key] = isIsoOrEmpty(value) ? value : field.default; break;
      case "items": {
        const items = Array.isArray(value) ? value : [];
        const seen = new Set<string>();
        out[field.key] = items.slice(0, MAX_LIST_ITEMS).flatMap(item => {
          if (typeof item !== "object" || item === null) return [];
          const entry = item as Record<string, unknown>;
          if (typeof entry.text !== "string" || !entry.text.trim() || typeof entry.id !== "string" || !ID.test(entry.id) || seen.has(entry.id)) return [];
          seen.add(entry.id);
          const result: ListItem = { id: entry.id, text: entry.text.slice(0, MAX_ITEM_TEXT) };
          if (field.checkable) result.done = entry.done === true;
          if (field.links && typeof entry.url === "string" && safeExternalUrl(entry.url)) result.url = safeExternalUrl(entry.url)!;
          return [result];
        });
        break;
      }
    }
  }
  return out;
}
