import { test, expect } from "./fixtures.mjs";

// 5.0.7 Academic Life & Productivity journeys J177–J186, demo workspace, real production build, iPad Pro 11 landscape.
// docs/5.0.7/SCHEDULE-ENGINE-5.0.7.md, PRODUCTIVITY-5.0.7.md, ACADEMIC-INTELLIGENCE-5.0.7.md, DASHBOARD-5.0.7.md.
const SCHEDULE = "northstar-5-school-schedule-v1";
const PLANNER = "northstar-5-planner-v1";

test.use({ viewport: { width: 1194, height: 834 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
});
const localDay = (page, days) => page.evaluate(offset => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString("en-CA"); }, days);
const stored = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "null"), key);
const strip = page => page.locator(".schedule-strip li").evaluateAll(items => items.map(li => ({ off: li.classList.contains("is-off"), label: li.querySelector("b")?.textContent ?? "" })));

/** A Monday-anchored A/B schedule: A has Biology (bio-112) first, B has Academic Writing (eng-204); the anchor is a past Monday. */
async function seedSchedule(page, extra = {}) {
  const anchor = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return d.toLocaleDateString("en-CA"); });
  const p = (id, kind, name, start, end, courseId, room) => ({ id, kind, name, start, end, ...(courseId ? { courseId } : {}), ...(room ? { room } : {}) });
  const schedule = { format: "northstar-school-schedule", schemaVersion: 1, revision: 1, updatedAt: new Date().toISOString(), timeZone: "",
    rotation: { dayLabels: ["A", "B"], anchors: [{ date: anchor, day: 0 }], schoolWeekdays: [1, 2, 3, 4, 5], weekdayRule: null },
    templates: [{ id: "ta", name: "A day", periods: [p("a1", "class", "Biology", "08:00", "09:20", "bio-112", "S-104"), p("a2", "lunch", "Lunch", "11:00", "11:35")] },
      { id: "tb", name: "B day", periods: [p("b1", "class", "Academic Writing", "08:00", "09:20", "eng-204", "E-3"), p("b2", "lunch", "Lunch", "11:00", "11:35")] }],
    dayTemplates: ["ta", "tb"], exceptions: [], extra: {}, ...extra };
  await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [SCHEDULE, schedule]);
  return schedule;
}

test("J177 the A/B rotation is built in the app, saved only on Save, and a closure pauses the rotation (D-507-03)", async ({ page }) => {
  await page.goto("/schedule");
  await expect(page.getByRole("heading", { name: "Set up your rotation" })).toBeVisible();
  await page.getByRole("button", { name: "Start an A/B rotation" }).click();
  expect(await stored(page, SCHEDULE)).toBeNull(); // a draft: nothing saved yet
  await page.getByRole("navigation", { name: "Schedule sections" }).getByRole("button", { name: "Bell schedules" }).click();
  const first = page.locator(".schedule-columns, .schedule-bells, main").getByRole("button", { name: "Class", exact: true }).first();
  await first.click();
  await page.getByRole("textbox", { name: "Name" }).first().fill("Biology");
  await page.getByRole("combobox", { name: "Course" }).first().selectOption("bio-112");
  await page.getByRole("button", { name: "Save schedule" }).click();
  await expect(page.getByRole("button", { name: "Save schedule" })).toHaveCount(0);
  const saved = await stored(page, SCHEDULE);
  expect(saved.rotation.dayLabels).toEqual(["A", "B"]);
  expect(saved.templates.flatMap(t => t.periods).find(p => p.name === "Biology")).toMatchObject({ kind: "class", courseId: "bio-112" });

  await page.getByRole("navigation", { name: "Schedule sections" }).getByRole("button", { name: "Overview" }).click();
  const before = await strip(page);
  const school = before.map((day, i) => ({ ...day, i })).filter(day => !day.off);
  expect(school.length).toBeGreaterThan(3);
  for (let k = 1; k < school.length; k++) expect(school[k].label).not.toBe(school[k - 1].label); // alternates over school days, not weekdays
  // Close the second school day in the strip: it shows Off and the next school day takes its rotation day.
  const [closed, after] = [school[1], school[2]];
  const closedDate = await localDay(page, closed.i);
  await page.getByRole("navigation", { name: "Schedule sections" }).getByRole("button", { name: "Exceptions" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Snow day");
  await page.getByRole("textbox", { name: "From", exact: true }).fill(closedDate);
  await page.getByRole("textbox", { name: "To", exact: true }).fill(closedDate);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Save schedule" }).click();
  await page.getByRole("navigation", { name: "Schedule sections" }).getByRole("button", { name: "Overview" }).click();
  const now = await strip(page);
  expect(now[closed.i]).toMatchObject({ off: true, label: "Off" });
  expect(now[after.i].label).toBe(closed.label);
  expect((await stored(page, SCHEDULE)).exceptions).toEqual([expect.objectContaining({ kind: "closure", label: "Snow day", startsOn: closedDate, endsOn: closedDate })]);
});

test("J178 an .ics file is previewed, mapped to rotation days and added only to the draft; Save makes it real", async ({ page }) => {
  await page.goto("/");
  await seedSchedule(page, { templates: [{ id: "ta", name: "A day", periods: [] }, { id: "tb", name: "B day", periods: [] }] });
  await page.goto("/schedule");
  await page.getByRole("navigation", { name: "Schedule sections" }).getByRole("button", { name: "Import" }).click();
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0",
    "BEGIN:VEVENT", "UID:1", "DTSTART:20270111T080000", "DTEND:20270111T092000", "SUMMARY:Chemistry", "LOCATION:C-2", "END:VEVENT",
    "BEGIN:VEVENT", "UID:2", "DTSTART:20270111T113000", "DTEND:20270111T120000", "SUMMARY:Lunch", "END:VEVENT",
    "BEGIN:VEVENT", "UID:3", "DTSTART:20270112T080000", "DTEND:20270112T092000", "SUMMARY:Spanish", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  await page.locator("input[type=file][accept*='.ics']").setInputFiles({ name: "school.ics", mimeType: "text/calendar", buffer: Buffer.from(ics) });
  const copies = page.getByRole("combobox", { name: "Copy the periods of" });
  await copies.nth(0).selectOption("2027-01-11");
  await copies.nth(1).selectOption("2027-01-12");
  await expect(page.locator(".schedule-import-confirm")).toContainText("3 periods");
  await page.getByRole("button", { name: "Add to my draft" }).click();
  expect((await stored(page, SCHEDULE)).templates.flatMap(t => t.periods)).toEqual([]); // still only a draft
  await page.getByRole("button", { name: "Save schedule" }).click();
  const names = (await stored(page, SCHEDULE)).templates.flatMap(t => t.periods.map(p => p.name)).sort();
  expect(names).toEqual(["Chemistry", "Lunch", "Spanish"]);
});

test("J179 the calendar shows the school day: A/B banners, classes from the schedule, categories and search", async ({ page }) => {
  await page.goto("/");
  await seedSchedule(page);
  const monday = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toLocaleDateString("en-CA"); });
  await page.goto("/calendar?view=week&date=" + monday);
  await expect(page.getByRole("button", { name: /^School day: B day/ }).first()).toBeVisible(); // the anchor Monday a week earlier was A; five school days later is B
  await page.getByRole("button", { name: /^Class: Academic Writing/ }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("SCHOOL SCHEDULE");
  await expect(sheet.getByRole("link", { name: "Edit in Schedule" })).toBeVisible();
  await sheet.getByRole("button", { name: /Close/ }).first().click();
  await page.getByRole("button", { name: "School day", exact: true }).click();
  await expect(page).toHaveURL(/hide=school/);
  await expect(page.getByRole("button", { name: /^School day: / })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search the calendar" }).fill("biology");
  await expect(page.getByRole("button", { name: /^Class: Academic Writing/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Class: Biology/ }).first()).toBeVisible();
});

test("J180 Planner: quick capture, a task done, and an effort estimate that changes the workload forecast", async ({ page }) => {
  await page.goto("/planner");
  await page.getByRole("textbox", { name: "Title" }).fill("Print the lab sheet");
  await page.getByRole("button", { name: /^Add|^Save/ }).first().click();
  const tasks = page.getByRole("region", { name: "Tasks and notes" });
  await expect(tasks).toContainText("Print the lab sheet");
  expect((await stored(page, PLANNER)).tasks).toEqual([expect.objectContaining({ title: "Print the lab sheet", kind: "task", done: false })]);
  await tasks.getByRole("button", { name: "Mark done: Print the lab sheet" }).click();
  await expect.poll(async () => (await stored(page, PLANNER)).tasks[0].done).toBe(true);
  const workload = page.getByRole("region", { name: "What’s coming" });
  await workload.getByRole("button", { name: "14 days" }).click();
  const day = workload.locator(".planner-heat button").filter({ has: page.locator("i") }).first();
  await day.click();
  const level = () => day.getAttribute("class");
  const was = await level();
  await workload.locator(".planner-workload-day").getByRole("button", { name: "Heavy" }).first().click();
  await expect.poll(level).not.toBe(was);
  expect(Object.values((await stored(page, PLANNER)).effort)).toContain("heavy");
  await expect(workload).toContainText("not a prediction");
});

test("J181 a grade target is yours: set in the Gradebook, shown on the course and dashboard, never an official value", async ({ page }) => {
  const writes = [];
  page.on("request", request => { if (request.method() !== "GET" && /canvas|\/api\//i.test(request.url())) writes.push(request.url()); });
  await page.goto("/gradebook");
  const goals = page.locator("#goals");
  await goals.getByRole("spinbutton", { name: "Target for BIO 112 (percent)" }).fill("92");
  await goals.getByRole("spinbutton", { name: "Target for BIO 112 (percent)" }).blur();
  await expect.poll(async () => (await stored(page, PLANNER))?.goals?.["bio-112"]?.target).toBe(92);
  await expect(goals).toContainText("SCENARIO");
  await page.goto("/courses/bio-112/overview");
  const stand = page.getByRole("region", { name: "Where you stand" });
  await expect(stand).toContainText("92%");
  await expect(stand).toContainText("Official (demo data)");
  expect(writes).toEqual([]);
});

test("J182 assignment connections: marking period, linked events and your effort estimate, which survives a reload", async ({ page }) => {
  await page.goto("/assignments/a-bio-05");
  const related = page.getByRole("region", { name: "Related" });
  await expect(related).toBeVisible();
  await related.getByRole("button", { name: "Moderate" }).click();
  await expect(related.getByRole("button", { name: "Moderate" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("region", { name: "Related" }).getByRole("button", { name: "Moderate" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("region", { name: "Related" }).getByRole("link", { name: "Plan study time" }).click();
  await expect(page).toHaveURL(/\/planner$/);
});

test("J183 the course homepage shows when it meets, the next class and the course's activity", async ({ page }) => {
  await page.goto("/");
  await seedSchedule(page);
  await page.goto("/courses/bio-112/overview");
  const meets = page.getByRole("region", { name: "When it meets" });
  await expect(meets).toContainText("A day");
  await expect(meets).toContainText("Room S-104");
  await expect(meets).toContainText("Next class:");
  const activity = page.getByRole("region", { name: "Activity" });
  await expect(activity).toContainText("Graded:");
  await activity.getByRole("button", { name: "Yours" }).click();
  await expect(activity).not.toContainText("Graded:");
});

test("J184 schedule and planner backup: exported, checked, previewed and restored; a foreign file changes nothing", async ({ page }) => {
  await page.goto("/");
  await seedSchedule(page);
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ format: "northstar-planner", schemaVersion: 1, revision: 1, updatedAt: new Date().toISOString(), tasks: [], effort: {}, goals: { "bio-112": { target: 88, note: "", setAt: new Date().toISOString() } }, focus: [], extra: {} })), PLANNER);
  await page.goto("/settings");
  const panel = page.getByRole("region", { name: "Back up your schedule and planner" });
  const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", { name: "Export schedule and planner" }).click()]);
  const text = await (await download.createReadStream()).toArray().then(chunks => Buffer.concat(chunks).toString("utf8"));
  expect(JSON.parse(text)).toMatchObject({ format: "northstar-personal-backup", schedule: { rotation: { dayLabels: ["A", "B"] } }, planner: { goals: { "bio-112": { target: 88 } } } });
  // A foreign file is refused and nothing changes.
  await panel.locator("input[type=file]").setInputFiles({ name: "other.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "something-else" })) });
  await expect(panel).toContainText("Not restored");
  // Remove the schedule, then restore it from the exported file after the preview.
  await page.evaluate(key => localStorage.removeItem(key), SCHEDULE);
  await page.reload();
  await panel.locator("input[type=file]").setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await expect(panel.getByRole("group", { name: "Backup to restore" })).toContainText("A/B rotation");
  expect(await stored(page, SCHEDULE)).toBeNull(); // the preview changes nothing
  await panel.getByRole("button", { name: "Replace with this backup" }).click();
  await expect(panel).toContainText("restored");
  expect((await stored(page, SCHEDULE)).templates.map(t => t.name)).toEqual(["A day", "B day"]);
});

test("J185 D-507-04: every Theme World's own status-badge styling wins over the base badge", async ({ page }) => {
  const expectations = {
    ember: el => getComputedStyle(el).borderTopLeftRadius === "3px",
    frost: el => getComputedStyle(el).fontWeight === "600",
    glass: el => /blur/.test(getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter || ""),
    nebula: el => /14px/.test(getComputedStyle(el).boxShadow),
    light: el => getComputedStyle(el).borderTopColor === "rgba(0, 0, 0, 0)",
  };
  for (const [world, check] of Object.entries(expectations)) {
    await page.goto("/");
    await page.evaluate(value => localStorage.setItem("northstar-theme", value), world);
    await page.goto("/assignments");
    await expect(page.locator(`html[data-theme="${world}"]`)).toHaveCount(1);
    const badge = page.locator(".cw-status").first();
    await expect(badge).toBeVisible();
    await expect.poll(() => badge.evaluate(check), { message: world }).toBe(true);
  }
});

test("J186 every on-demand screen still opens offline after one visit (D-507-02)", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  for (const [path, heading] of [["/calendar", "Calendar"], ["/planner", "Today"], ["/schedule", "Schedule"], ["/gradebook", "Gradebook"], ["/settings", "Settings"]]) {
    await page.goto(path);
    await expect(page.locator(".screen-loading")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
  }
  await context.setOffline(false);
});
