/**
 * SIMULATED PROVIDER DATA — NOT CANVAS (docs/5.0.1/PROVIDER-INTEGRATION-ARCHITECTURE.md section 7).
 *
 * A deterministic dataset shaped like Canvas REST responses, used by the simulated upstream (fixture-canvas.ts) for
 * development, unit/integration tests and browser journeys. Dates are relative to `now` so journeys stay meaningful on
 * any day. Nothing here was retrieved from a real institution. It deliberately contains hostile and awkward input:
 * 64-bit IDs, script/style/iframe markup, javascript: links, null optional fields, a missing due date, a hidden
 * score, a locked assignment, a module whose items are not inlined and a course whose Files tab is not available.
 */
export const FIXTURE_TENANT_ORIGIN = "https://canvas.simulated.northstar.invalid";
export const FIXTURE_TENANT_SCOPE = "canvas.simulated.northstar.invalid";

export type FixtureScenario =
  | "baseline" | "due-date-changed" | "grade-posted" | "assignment-removed" | "course-concluded"
  | "rate-limit-once" | "outage-page-2" | "malformed-pages" | "revoke-token" | "expire-token" | "slow-responses"
  /** 5.0.5.6: Canvas accepts the token but refuses users/self/profile with 403, as the owner's school did. */
  | "profile-forbidden" | "edge-block" | "edge-requires-browser-ua"
  /** 5.0.5.7: one course has its Pages area turned off; Canvas answers the pages list with 404, as the owner's school did. */
  | "pages-disabled";

export const FIXTURE_SCENARIOS: FixtureScenario[] = ["baseline", "due-date-changed", "grade-posted", "assignment-removed", "course-concluded", "rate-limit-once", "outage-page-2", "malformed-pages", "revoke-token", "expire-token", "slow-responses", "profile-forbidden", "edge-block", "edge-requires-browser-ua", "pages-disabled"];

type Json = Record<string, unknown>;

export const IDS = {
  bio: "1000000000000000101",
  hist: "1000000000000000102",
  chem: "88001",
  termFall: "7001",
  termSpring: "7000",
  user: "1000000000000009999",
} as const;

export interface FixtureDataset {
  profile: Json;
  courses: Json[];
  enrollments: Json[];
  assignmentGroups: Record<string, Json[]>;
  assignments: Record<string, Json[]>;
  submissions: Record<string, Json[]>;
  modules: Record<string, Json[]>;
  moduleItems: Record<string, Json[]>;
  pages: Record<string, Json[]>;
  files: Record<string, Json[] | "forbidden">;
  calendarEvents: Json[];
}

function at(now: Date, days: number, hour = 23, minute = 59): string {
  const date = new Date(now.getTime() + days * 86_400_000);
  date.setUTCHours(hour, minute, 0, 0);
  return date.toISOString().replace(".000Z", "Z");
}

export function createFixtureDataset(now: Date, scenario: FixtureScenario = "baseline"): FixtureDataset {
  const o = FIXTURE_TENANT_ORIGIN;
  const fall = { id: IDS.termFall, name: "Fall 2026", start_at: at(now, -97, 7, 0), end_at: at(now, 19, 23, 0) };
  const spring = { id: IDS.termSpring, name: "Spring 2026", start_at: at(now, -300, 7, 0), end_at: at(now, -190, 23, 0) };
  const courses: Json[] = [
    { id: IDS.bio, uuid: "bio220uuidSIM", name: "Cell Biology", course_code: "BIO 220", workflow_state: "available", enrollment_term_id: IDS.termFall, term: fall, start_at: fall.start_at, end_at: null, time_zone: "America/Chicago", teachers: [{ id: "501", display_name: "Dr. Ada Lin" }] },
    { id: IDS.hist, uuid: "hist105uuidSIM", name: "My History Nickname", original_name: "Modern World History", course_code: "HIST 105", workflow_state: scenario === "course-concluded" ? "completed" : "available", enrollment_term_id: IDS.termFall, term: fall, start_at: null, end_at: null, time_zone: "America/Chicago", teachers: [{ id: "502", display_name: "Prof. Malik Osei" }] },
    { id: IDS.chem, uuid: "chem101uuidSIM", name: "General Chemistry I", course_code: "CHEM 101", workflow_state: "completed", enrollment_term_id: IDS.termSpring, term: spring, start_at: spring.start_at, end_at: spring.end_at, time_zone: "America/Chicago", teachers: [] },
  ];
  const enrollments: Json[] = [
    { id: "9101", course_id: IDS.bio, type: "StudentEnrollment", enrollment_state: "active", course_section_id: "3101", grades: { current_score: 91.5, final_score: 84.2, current_grade: "A-", final_grade: "B", html_url: o + "/courses/" + IDS.bio + "/grades/" + IDS.user } },
    { id: "9102", course_id: IDS.hist, type: "StudentEnrollment", enrollment_state: "active", course_section_id: "3102", grades: { current_score: null, final_score: null, current_grade: null, final_grade: null, html_url: o + "/courses/" + IDS.hist + "/grades/" + IDS.user } },
    { id: "9103", course_id: IDS.chem, type: "StudentEnrollment", enrollment_state: "completed", course_section_id: "3103", grades: { current_score: 88, final_score: 88, current_grade: "B+", final_grade: "B+", html_url: o + "/courses/" + IDS.chem + "/grades/" + IDS.user } },
  ];
  const assignment = (course: string, id: string, extra: Json): Json => ({
    id, course_id: course, html_url: o + "/courses/" + course + "/assignments/" + id, published: true, locked_for_user: false, grading_type: "points",
    submission_types: ["online_upload"], allowed_attempts: -1, omit_from_final_grade: false, description: "", unlock_at: null, lock_at: null, updated_at: at(now, -20, 12, 0), ...extra,
  });
  const bioAssignments: Json[] = [
    assignment(IDS.bio, "1000000000000000201", {
      name: "Lab Report 3: Enzyme Kinetics", due_at: scenario === "due-date-changed" ? at(now, 1) : at(now, 2), points_possible: 50, assignment_group_id: "401",
      description: "<p>Write up your <strong>enzyme kinetics</strong> lab.</p><script>alert('x')</script><style>p{color:red}</style><ul><li>Introduction &amp; hypothesis</li><li>Methods</li></ul><p>See the <a href=\"https://example.org/lab-guide\">lab guide</a> and <a href=\"javascript:alert(1)\">this</a>.</p><img src=x onerror=alert(1)><iframe src=\"https://evil.example\"></iframe>",
      rubric: [{ id: "_r1", description: "Data analysis", points: 30, ratings: [{ description: "Complete", points: 30 }, { description: "Partial", points: 15 }] }, { id: "_r2", description: "Writing quality", points: 20, ratings: [{ description: "Clear", points: 20 }] }],
      updated_at: scenario === "due-date-changed" ? at(now, 0, 8, 0) : at(now, -20, 12, 0),
    }),
    assignment(IDS.bio, "1000000000000000202", { name: "Problem Set 6", due_at: at(now, -3), points_possible: 20, assignment_group_id: "402", rubric: [{ id: "_p1", description: "Correctness", points: 15, ratings: [] }, { id: "_p2", description: "Presentation", points: 5, ratings: [] }] }),
    assignment(IDS.bio, "1000000000000000203", { name: "Reading Response: Chapter 9", due_at: at(now, -1), points_possible: 10, assignment_group_id: "402", submission_types: ["online_text_entry"] }),
    assignment(IDS.bio, "1000000000000000204", { name: "Midterm Project Proposal", due_at: null, points_possible: null, assignment_group_id: "403", submission_types: ["external_tool"], external_tool_tag_attributes: { url: "https://tool.simulated.northstar.invalid/launch" } }),
    assignment(IDS.bio, "1000000000000000205", { name: "Quiz 4: Membranes", due_at: at(now, 5), points_possible: 15, assignment_group_id: "403", submission_types: ["online_quiz"] }),
    assignment(IDS.bio, "1000000000000000206", { name: "Lab Safety Acknowledgement", due_at: at(now, -10), points_possible: 5, assignment_group_id: "401" }),
  ];
  const histAssignments: Json[] = [
    assignment(IDS.hist, "1000000000000000301", { name: "Essay: The Industrial Revolution", due_at: at(now, 7), points_possible: 100, assignment_group_id: "411", unlock_at: at(now, 1, 6, 0), locked_for_user: true, lock_explanation: "This assignment is locked until <b>tomorrow</b>." }),
    assignment(IDS.hist, "1000000000000000302", { name: scenario === "due-date-changed" ? "Map Exercise (revised)" : "Map Exercise", due_at: at(now, 1), points_possible: 10, assignment_group_id: "412" }),
    assignment(IDS.hist, "1000000000000000303", { name: "Primary Source Analysis 1", due_at: at(now, -14), points_possible: 10, assignment_group_id: "412" }),
    assignment(IDS.hist, "1000000000000000304", { name: "Primary Source Analysis 2", due_at: at(now, 10), points_possible: 10, assignment_group_id: "412" }),
    assignment(IDS.hist, "1000000000000000305", { name: "Timeline Draft", due_at: at(now, 12), points_possible: 15, assignment_group_id: "412", description: "<p>Build your timeline in the <a href=\"https://docs.google.com/document/d/simulated-timeline-template/edit\">timeline template</a>, then turn it in.</p>" }),
  ].filter(item => !(scenario === "assignment-removed" && item.id === "1000000000000000302"));
  const chemAssignments: Json[] = [assignment(IDS.chem, "88201", { name: "Final Exam", due_at: at(now, -200), points_possible: 100, assignment_group_id: "421" })];

  const submission = (course: string, assignmentId: string, id: string, extra: Json): Json => ({
    id, assignment_id: assignmentId, user_id: IDS.user, workflow_state: "unsubmitted", submitted_at: null, graded_at: null, posted_at: null, late: false, missing: false, excused: false,
    score: null, grade: null, attempt: null, submission_comments: [], rubric_assessment: null, preview_url: o + "/courses/" + course + "/assignments/" + assignmentId + "/submissions/" + IDS.user + "?preview=1", ...extra,
  });
  const graded = scenario === "grade-posted";
  const bioSubmissions: Json[] = [
    submission(IDS.bio, "1000000000000000201", "1000000000000000601", {}),
    submission(IDS.bio, "1000000000000000202", "1000000000000000602", { workflow_state: "graded", submitted_at: at(now, -4, 18, 0), graded_at: at(now, -2, 15, 0), posted_at: at(now, -2, 15, 0), score: 18, grade: "18", attempt: 1, submission_comments: [{ id: "1", author_name: "Dr. Ada Lin", created_at: at(now, -2, 15, 0), comment: "Great work on question 4. Review the <em>Michaelis–Menten</em> derivation." }], rubric_assessment: { _p1: { points: 14, comments: "One sign error in 3b." }, _p2: { points: 4, comments: "" } } }),
    submission(IDS.bio, "1000000000000000203", "1000000000000000603", graded
      ? { workflow_state: "graded", submitted_at: at(now, 0, 1, 30), graded_at: at(now, 0, 9, 0), posted_at: at(now, 0, 9, 0), late: true, score: 9, grade: "9", attempt: 1, submission_comments: [{ id: "2", author_name: "Dr. Ada Lin", created_at: at(now, 0, 9, 0), comment: "Thoughtful response." }] }
      : { workflow_state: "submitted", submitted_at: at(now, 0, 1, 30), late: true, attempt: 1 }),
    submission(IDS.bio, "1000000000000000204", "1000000000000000604", {}),
    submission(IDS.bio, "1000000000000000205", "1000000000000000605", {}),
    submission(IDS.bio, "1000000000000000206", "1000000000000000606", { missing: true }),
  ];
  const histSubmissions: Json[] = [
    submission(IDS.hist, "1000000000000000303", "1000000000000000703", { workflow_state: "graded", submitted_at: at(now, -15, 20, 0), graded_at: at(now, -12, 10, 0), posted_at: null, score: null, grade: null, attempt: 1 }),
  ];
  const chemSubmissions: Json[] = [submission(IDS.chem, "88201", "88601", { workflow_state: "graded", submitted_at: at(now, -200, 10, 0), graded_at: at(now, -198, 10, 0), posted_at: at(now, -198, 10, 0), score: 87, grade: "87", attempt: 1 })];

  const item = (course: string, module: string, id: string, extra: Json): Json => ({ id, module_id: module, indent: 0, published: true, html_url: o + "/courses/" + course + "/modules/items/" + id, ...extra });
  const bioModules: Json[] = [
    { id: "801", name: "Week 12: Enzymes", position: 1, unlock_at: null, state: "started", require_sequential_progress: false, published: true, items_count: 8, items: [
      item(IDS.bio, "801", "8101", { title: "Before class", type: "SubHeader", position: 1, html_url: undefined }),
      item(IDS.bio, "801", "8102", { title: "Enzyme Kinetics Overview", type: "Page", position: 2, page_url: "enzyme-kinetics-overview", content_id: "9001" }),
      item(IDS.bio, "801", "8103", { title: "Lab3-Handout.pdf", type: "File", position: 3, content_id: "1000000000000000801" }),
      item(IDS.bio, "801", "8104", { title: "Lab Report 3: Enzyme Kinetics", type: "Assignment", position: 4, content_id: "1000000000000000201", completion_requirement: { type: "must_submit" } }),
      item(IDS.bio, "801", "8105", { title: "Quiz 4: Membranes", type: "Quiz", position: 5, content_id: "77" }),
      item(IDS.bio, "801", "8106", { title: "Week 12 Discussion", type: "Discussion", position: 6, content_id: "66" }),
      item(IDS.bio, "801", "8107", { title: "Khan Academy: Enzymes", type: "ExternalUrl", position: 7, external_url: "https://www.khanacademy.org/science/biology/energy-and-enzymes" }),
      item(IDS.bio, "801", "8108", { title: "Publisher Homework", type: "ExternalTool", position: 8, external_url: "https://tool.simulated.northstar.invalid/launch" }),
    ] },
    { id: "802", name: "Week 13: Cell Signaling", position: 2, unlock_at: at(now, 5, 6, 0), state: "locked", require_sequential_progress: true, published: true, items_count: 2 },
  ];
  const moduleItems: Record<string, Json[]> = {
    "802": [
      item(IDS.bio, "802", "8201", { title: "Signaling Pathways", type: "Page", position: 1, page_url: "signaling-pathways", content_id: "9003", content_details: { locked_for_user: true } }),
      item(IDS.bio, "802", "8202", { title: "Interactive Simulation", type: "Hologram", position: 2 }),
    ],
    "811": [item(IDS.hist, "811", "8301", { title: "Course Welcome", type: "Page", position: 1, page_url: "course-welcome", content_id: "9101" })],
  };
  const histModules: Json[] = [{ id: "811", name: "Unit 4: Industrialization", position: 1, unlock_at: null, state: "unlocked", require_sequential_progress: false, published: true, items_count: 1 }];
  const page = (course: string, id: string, slug: string, title: string, extra: Json): Json => ({ page_id: id, url: slug, title, html_url: o + "/courses/" + course + "/pages/" + slug, updated_at: at(now, -6, 9, 0), published: true, front_page: false, locked_for_user: false, ...extra });
  const pages: Record<string, Json[]> = {
    [IDS.bio]: [
      page(IDS.bio, "9001", "enzyme-kinetics-overview", "Enzyme Kinetics Overview", { body: "<h2>Overview</h2><p>Enzymes lower activation energy.</p><ol><li>Substrate binding</li><li>Catalysis</li></ol><p>Read <a href=\"https://en.wikipedia.org/wiki/Enzyme_kinetics\">Enzyme kinetics</a>.</p><script>document.cookie</script><p onclick=\"steal()\">Vmax &amp; K<sub>m</sub> are key.</p>" }),
      page(IDS.bio, "9002", "syllabus-notes", "Syllabus Notes", { front_page: true, body: "<p>Office hours: Tuesdays 2&ndash;4pm.</p>" }),
      page(IDS.bio, "9003", "signaling-pathways", "Signaling Pathways", { locked_for_user: true, body: "<p>Locked until next week.</p>" }),
    ],
    [IDS.hist]: [page(IDS.hist, "9101", "course-welcome", "Course Welcome", { front_page: true, body: "<p>Welcome to HIST 105.</p>" })],
  };
  const files: Record<string, Json[] | "forbidden"> = {
    [IDS.bio]: [
      { id: "1000000000000000801", display_name: "Lab3-Handout.pdf", filename: "Lab3-Handout.pdf", "content-type": "application/pdf", size: 482133, updated_at: at(now, -8, 12, 0), locked: false, hidden: false, locked_for_user: false, url: o + "/files/1000000000000000801/download?download_frd=1&verifier=SECRETVERIFIER" },
      { id: "1000000000000000802", display_name: "Enzyme Data.xlsx", filename: "Enzyme_Data.xlsx", "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", size: 18220, updated_at: at(now, -8, 12, 0), locked: false, hidden: false, locked_for_user: false, url: o + "/files/1000000000000000802/download?verifier=SECRETVERIFIER2" },
    ],
    [IDS.hist]: "forbidden",
  };
  const event = (id: string, course: string, title: string, start: string, end: string | null, extra: Json = {}): Json => ({ id, title, context_code: "course_" + course, start_at: start, end_at: end, all_day: false, location_name: null, description: null, html_url: o + "/calendar?event_id=" + id, workflow_state: "active", ...extra });
  const calendarEvents: Json[] = [
    event("5001", IDS.bio, "Lab Section — Room 214", at(now, 1, 19, 0), at(now, 1, 21, 0), { location_name: "Science Hall 214" }),
    event("5002", IDS.bio, "Exam Review Session", at(now, 4, 22, 0), at(now, 4, 23, 30), { description: "<p>Bring questions about <b>enzymes</b>.</p>" }),
    event("5003", IDS.hist, "Guest Lecture: Archives", at(now, 3, 17, 0), at(now, 3, 18, 15)),
    event("5004", IDS.hist, "Cancelled Seminar", at(now, 6, 17, 0), at(now, 6, 18, 0), { workflow_state: "deleted" }),
  ];
  return {
    profile: { id: IDS.user, name: "Simulated Student", short_name: "Student" },
    courses, enrollments,
    assignmentGroups: {
      [IDS.bio]: [{ id: "401", name: "Labs", position: 1, group_weight: 40 }, { id: "402", name: "Problem Sets", position: 2, group_weight: 30 }, { id: "403", name: "Exams & Projects", position: 3, group_weight: 30 }],
      [IDS.hist]: [{ id: "411", name: "Essays", position: 1, group_weight: 60 }, { id: "412", name: "Exercises", position: 2, group_weight: 40 }],
      [IDS.chem]: [{ id: "421", name: "Exams", position: 1, group_weight: 100 }],
    },
    assignments: { [IDS.bio]: bioAssignments, [IDS.hist]: histAssignments, [IDS.chem]: chemAssignments },
    submissions: { [IDS.bio]: bioSubmissions, [IDS.hist]: histSubmissions, [IDS.chem]: chemSubmissions },
    modules: { [IDS.bio]: bioModules, [IDS.hist]: histModules, [IDS.chem]: [] },
    moduleItems,
    pages,
    files,
    calendarEvents,
  };
}
