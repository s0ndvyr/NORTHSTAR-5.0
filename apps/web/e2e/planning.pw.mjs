import { test, expect } from "@playwright/test";

// Phase 5.0.3 journeys J70–J74: course archive/hide (WC-04), the five calendar views with priority stacking, recurrence
// with edit-one-versus-series, time zones and all-day events, and conflict suggestions the student applies. They use the
// local demo workspace only (no provider), so they run in parallel with the other workspace journeys.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
  await page.goto("/");
});

const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")));
/** A calendar date (YYYY-MM-DD) `days` from today in the browser's zone, optionally moved to a weekday (0 = Sunday). */
const dateFromToday = (page, days, weekday) => page.evaluate(([offset, wanted]) => {
  const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() + offset);
  if (wanted !== null) while (date.getDay() !== wanted) date.setDate(date.getDate() + 1);
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}, [days, weekday ?? null]);

async function addEvent(page, { title, starts, ends, type, zone, repeat, count }) {
  await page.getByRole("button", { name: "Add event" }).click();
  const form = page.getByRole("form", { name: "Event editor" });
  await form.getByLabel("Event title").fill(title);
  if (type) await form.getByLabel("Event type").selectOption({ label: type });
  if (zone) await form.getByLabel("Time zone").selectOption(zone);
  await form.getByLabel("Starts").fill(starts);
  await form.getByLabel("Ends").fill(ends);
  if (repeat) {
    await form.getByLabel("Repeats").selectOption(repeat);
    await form.getByLabel("Repeat ends").selectOption("count");
    await form.getByRole("spinbutton", { name: "Number of times" }).fill(String(count));
  }
  await form.getByRole("button", { name: "Save event" }).click();
  await expect(form).toHaveCount(0);
}

test("J70 WC-04 hide and archive keep every linked record, leave active planning, and are reversible", async ({ page }) => {
  // Negative control: before archiving, the BIO 112 assignment due today is part of active planning.
  await expect(page.getByText("Module 6 knowledge check").first()).toBeVisible();
  await page.goto("/courses");
  // Hide and restore first (this also makes the first saved change, so later comparisons are like for like).
  await page.getByRole("button", { name: "Hide MAT 151" }).click();
  const hide = page.getByRole("dialog", { name: "Hide College Algebra?" });
  await expect(hide).toContainText("Nothing is deleted or unlinked");
  await hide.getByRole("button", { name: "Hide course" }).click();
  await expect(page.getByRole("status")).toContainText("MAT 151 hidden. Nothing was deleted.");
  await expect(page.locator(".course-card")).toHaveCount(3);
  await page.getByRole("tab", { name: /Hidden/ }).click();
  await expect(page.locator(".course-card", { hasText: "MAT 151" })).toContainText("Hidden by you");
  await page.getByRole("button", { name: "Restore MAT 151" }).click();
  await page.getByRole("dialog", { name: "Restore College Algebra?" }).getByRole("button", { name: "Restore course" }).click();
  await expect(page.getByRole("status")).toContainText("MAT 151 restored to active planning.");

  const before = await stored(page);
  await page.getByRole("tab", { name: /Active/ }).click();
  await page.getByRole("button", { name: "Archive BIO 112" }).click();
  const dialog = page.getByRole("dialog", { name: "Archive General Biology?" });
  await expect(dialog).toContainText("Everything linked to this course stays linked");
  await expect(dialog.locator(".linked-counts")).toContainText("2 assignments");
  await expect(dialog.locator(".linked-counts")).toContainText("1 calendar events");
  await dialog.getByRole("button", { name: "Archive course" }).click();
  await expect(page.getByRole("status")).toContainText("BIO 112 archived. Nothing was deleted.");

  // Stored data: only the course's own visibility changed; every linked collection is identical.
  const after = await stored(page);
  expect(after.courses.find(course => course.id === "bio-112").visibility).toBe("archived");
  for (const key of ["assignments", "events", "resources", "studyCards", "gradeItems", "writingDrafts", "artifacts", "term"]) expect(after[key]).toEqual(before[key]);
  expect(after.courses.filter(course => course.id !== "bio-112")).toEqual(before.courses.filter(course => course.id !== "bio-112"));

  // Out of active planning everywhere, still reachable as history.
  await page.goto("/");
  await expect(page.getByText("Module 6 knowledge check")).toHaveCount(0);
  await page.goto("/assignments");
  await expect(page.locator(".assignment-row", { hasText: "Module 6 knowledge check" })).toHaveCount(0);
  await page.getByLabel(/Include archived and concluded courses/).check();
  await expect(page.locator(".assignment-row", { hasText: "Module 6 knowledge check" })).toHaveCount(1);
  await page.goto("/calendar?view=agenda");
  await expect(page.locator(".calendar-item", { hasText: "Biology lecture" })).toHaveCount(0);
  await page.getByLabel(/Include archived and concluded courses/).check();
  await expect(page.locator(".calendar-item", { hasText: "Biology lecture" })).toHaveCount(1);
  await page.goto("/gradebook");
  await expect(page.locator(".grade-record", { hasText: "Cell structure quiz" })).toHaveCount(1); // WC-05 history kept
  await expect(page.locator(".grade-card", { hasText: "General Biology" }).locator(".eyebrow")).toHaveText("BIO 112 · ARCHIVED BY YOU");
  await page.getByRole("button", { name: "Open command palette" }).click();
  await page.getByRole("combobox", { name: "Search NORTHSTAR" }).fill("General Biology");
  await expect(page.getByRole("dialog", { name: "NORTHSTAR command palette" })).toContainText("Archived by you");
  await page.keyboard.press("Escape");

  // Restore from the course hub.
  await page.goto("/courses/bio-112");
  await expect(page.locator(".course-state-banner")).toContainText("Archived by you.");
  await page.locator(".course-state-banner").getByRole("button", { name: "Restore" }).click();
  await page.getByRole("dialog", { name: "Restore General Biology?" }).getByRole("button", { name: "Restore course" }).click();
  await expect(page.locator(".course-state-banner")).toHaveCount(0);
  const restored = await stored(page);
  expect(restored.courses.find(course => course.id === "bio-112").visibility).toBeUndefined();
  for (const key of ["assignments", "events", "resources", "studyCards", "gradeItems"]) expect(restored[key]).toEqual(before[key]);
  await page.goto("/");
  await expect(page.getByText("Module 6 knowledge check").first()).toBeVisible();
});

test("J71 calendar views: busy days stack by priority, never drop an item, and +N opens the full day", async ({ page }) => {
  // A fixed Wednesday inside the demo term (Fall 2026), far from the demo deadlines (which are relative to today), so the
  // Semester view shows it whatever day the suite runs.
  const day = "2026-09-16";
  await page.goto("/calendar?view=day&date=" + day);
  for (let index = 1; index <= 5; index += 1) await addEvent(page, { title: "Stack " + index, starts: day + "T14:00", ends: day + "T15:00", type: index === 1 ? "Exam" : "Study block" });
  // Day view: up to four columns; the fifth overlapping item is counted, not hidden.
  await expect(page.getByRole("button", { name: /^Exam: Stack 1/ })).toBeVisible();
  await page.getByRole("button", { name: /Show all 2 more items on/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.locator(".cal-detail")).toHaveCount(5);
  for (let index = 1; index <= 5; index += 1) await expect(sheet).toContainText("Stack " + index);
  // Most important first: the exam is listed before the study blocks at the same time.
  await expect(sheet.locator(".cal-detail").first()).toContainText("Stack 1");
  await sheet.getByRole("button", { name: "Close" }).click();

  // Overlaps in the visible range are reported; nothing moved on its own.
  await expect(page.getByRole("region", { name: "Conflicts and deadline pressure" })).toContainText("Study overlaps a fixed commitment");
  await page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: "Week" }).click();
  await expect(page.getByRole("button", { name: /Show all 4 more items on/ })).toBeVisible();
  await page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: "Month" }).click();
  await expect(page.getByRole("button", { name: /: 5 items$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Show all 2 more items on/ })).toBeVisible();
  await page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: "Semester" }).click();
  await expect(page.getByRole("gridcell", { name: /0 open deadlines, 1 exam, 4 other items/ })).toBeVisible();
  await page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: "Agenda" }).click();
  await expect(page.locator(".calendar-item", { hasText: /Stack \d/ })).toHaveCount(5);
  for (const event of (await stored(page)).events.filter(item => item.title.startsWith("Stack "))) expect(event.startsAt).toBe(new Date(await page.evaluate(key => new Date(key + "T14:00").toISOString(), day)).toISOString());
});

test("J72 recurrence: edit one date or the whole series, skip and restore a date", async ({ page }) => {
  const day = await dateFromToday(page, 14, 1); // a Monday at least two weeks ahead
  await page.goto("/calendar?view=day&date=" + day);
  await addEvent(page, { title: "Seminar series", starts: day + "T09:00", ends: day + "T10:00", repeat: "weekly", count: 3 });
  await page.goto("/calendar?view=agenda");
  const rows = page.locator(".calendar-item", { hasText: /Seminar (series|\(moved\))/ });
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("Repeats");

  // Edit only the second date.
  await page.getByRole("button", { name: "Edit Seminar series" }).nth(1).click();
  const form = page.getByRole("form", { name: "Event editor" });
  await expect(form).toContainText("EDIT ONE DATE OF A SERIES");
  await form.getByLabel("Event title").fill("Seminar (moved)");
  await form.getByRole("button", { name: "Save this date" }).click();
  await expect(page.locator(".calendar-item", { hasText: "Seminar (moved)" })).toContainText("changed for this date");
  await expect(page.locator(".calendar-item", { hasText: "Seminar series" })).toHaveCount(2);

  // Skip the third date, then restore it from the series editor.
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Skip Seminar series" }).nth(1).click();
  await expect(page.locator(".calendar-item", { hasText: "Seminar series" })).toHaveCount(1);
  await page.locator(".calendar-item", { hasText: "Seminar series" }).getByRole("button", { name: "Seminar series", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Edit series" }).click();
  await form.getByRole("button", { name: /^Restore / }).click();
  await expect(page.getByRole("status").first()).toContainText("Occurrence restored.");

  // Renaming the series renames every date except the one changed on its own.
  await form.getByLabel("Event title").fill("Seminar renamed");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".calendar-item", { hasText: "Seminar renamed" })).toHaveCount(2);
  await expect(page.locator(".calendar-item", { hasText: "Seminar (moved)" })).toHaveCount(1);
  const event = (await stored(page)).events.find(item => item.title === "Seminar renamed");
  expect(event.recurrence).toEqual({ frequency: "weekly", interval: 1, byWeekday: [1], count: 3 });
  expect(Object.keys(event.overrides)).toHaveLength(1);
  expect(event.exceptions).toBeUndefined();
});

test.describe("time zones", () => {
  test.use({ timezoneId: "America/Chicago" });
  test("J73 an event entered in another zone shows at the viewer's time; all-day events keep their dates", async ({ page }) => {
    const day = await dateFromToday(page, 21, 2); // a Tuesday three weeks ahead
    await page.goto("/calendar?view=day&date=" + day);
    await expect(page.locator(".page-intro")).toContainText("Times are shown in America/Chicago");
    await addEvent(page, { title: "Remote office hours", starts: day + "T15:00", ends: day + "T16:00", type: "Office hours", zone: "America/New_York" });
    await page.goto("/calendar?view=agenda");
    const row = page.locator(".calendar-item", { hasText: "Remote office hours" });
    await expect(row).toContainText("OFFICE HOURS");
    await expect(row.locator(".calendar-time")).toHaveText("2:00 PM – 3:00 PM");
    await row.getByRole("button", { name: "Remote office hours", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("3:00 PM in America/New_York");
    await page.keyboard.press("Escape");

    // A two-day all-day event appears on both dates in week view and is never shifted by the zone.
    await page.goto("/calendar?view=week&date=" + day);
    await page.getByRole("button", { name: "Add event" }).click();
    const form = page.getByRole("form", { name: "Event editor" });
    await form.getByLabel("Event title").fill("Reading days");
    await form.getByLabel("All day").check();
    await form.getByLabel("Start date").fill(day);
    const next = await page.evaluate(key => { const [y, m, d] = key.split("-").map(Number); const date = new Date(Date.UTC(y, m - 1, d + 1)); return date.toISOString().slice(0, 10); }, day);
    await form.getByLabel("End date").fill(next);
    await form.getByRole("button", { name: "Save event" }).click();
    await expect(page.locator(".cal-allday").getByRole("button", { name: /Reading days/ })).toHaveCount(2);
    const saved = (await stored(page)).events.find(item => item.title === "Reading days");
    expect(saved).toMatchObject({ allDay: true, startDate: day, endDate: next, timeZone: "America/Chicago" });
  });
});

test("J74 conflicts: a study block over a class is reported, and a suggested time applies only when the student accepts", async ({ page }) => {
  const day = await dateFromToday(page, 30, 4); // a Thursday a month ahead
  await page.goto("/calendar?view=day&date=" + day);
  await addEvent(page, { title: "Focus block", starts: day + "T11:00", ends: day + "T12:00", type: "Study block" });
  await addEvent(page, { title: "Lab session", starts: day + "T11:00", ends: day + "T12:30", type: "Class" });
  const panel = page.getByRole("region", { name: "Conflicts and deadline pressure" });
  await expect(panel).toContainText("Study overlaps a fixed commitment");
  await panel.getByRole("button", { name: "Suggest a time" }).click();
  await expect(panel.getByRole("status")).toContainText("Move “Focus block” to 8:00 AM?");
  // Negative control: proposing changes nothing.
  expect((await stored(page)).events.find(item => item.title === "Focus block").startsAt).toContain("T11:00:00");
  await panel.getByRole("button", { name: "Keep as is" }).click();
  expect((await stored(page)).events.find(item => item.title === "Focus block").startsAt).toContain("T11:00:00");
  await panel.getByRole("button", { name: "Suggest a time" }).click();
  await panel.getByRole("button", { name: "Move it" }).click();
  await expect(page.getByRole("status").first()).toContainText("Moved “Focus block” to 8:00 AM.");
  await expect(panel).toHaveCount(0);
  expect((await stored(page)).events.find(item => item.title === "Focus block").startsAt).toContain("T08:00:00");
});
