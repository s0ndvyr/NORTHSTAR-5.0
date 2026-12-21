import { test, expect } from "@playwright/test";
import { ROUTES, findSmallTargets, measureContrast, sampleGradientContrast } from "./contrast-shared.mjs";
import { movingElements, motionOf, stationary } from "./motion-helpers.mjs";

// NSX-021 / NS-UX-003 automated accessibility checks on every workspace route and detail page, in both themes.
// Not a substitute for screen-reader, zoom/reflow or physical iPad review (NSX-023), which remain manual.
const INTERACTIVE = /^\s*- (button|link|textbox|combobox|checkbox|radio|spinbutton|slider|switch|tab|menuitem|searchbox)(\s*\[[^\]]*\])?:?\s*$/;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
  await page.goto("/");
});

async function allRoutes(page) {
  const ids = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("northstar-5-academic-demo-v1")); return { assignments: s.assignments.map(item => item.id), course: s.courses[0].id }; });
  // 5.0.3: every calendar view, not only the default (Week).
  const views = ["day", "month", "semester", "agenda"].map(view => "/calendar?view=" + view);
  return [...ROUTES, ...views, ...ids.assignments.map(id => "/assignments/" + id), "/courses/" + ids.course];
}

// Experience Transformation: every Theme World (src/domain/worlds.ts) is checked on every route.
for (const theme of ["midnight", "nebula", "ember", "glass", "frost", "aurora", "light"]) {
  test(`${theme} theme: names, structure and WCAG AA text contrast on every route`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.evaluate(value => localStorage.setItem("northstar-theme", value), theme);
    const problems = [];
    for (const route of await allRoutes(page)) {
      await page.goto(route);
      await expect(page.locator("main#main-content")).toBeVisible();
      await expect(page.locator(".screen-loading")).toHaveCount(0); // D-507-02: an on-demand screen has loaded
      await page.waitForTimeout(200);
      const unnamed = (await page.locator("body").ariaSnapshot()).split("\n").filter(line => INTERACTIVE.test(line));
      if (unnamed.length) problems.push(`${route}: unnamed controls ${unnamed.join(" | ")}`);
      const structure = await page.evaluate(() => {
        const ids = {}; for (const element of document.querySelectorAll("[id]")) ids[element.id] = (ids[element.id] || 0) + 1;
        return { duplicates: Object.keys(ids).filter(id => ids[id] > 1), h1: document.querySelectorAll("h1").length, main: document.querySelectorAll("main").length, lang: document.documentElement.lang };
      });
      if (structure.duplicates.length) problems.push(`${route}: duplicate ids ${structure.duplicates}`);
      if (structure.h1 !== 1 || structure.main !== 1 || structure.lang !== "en") problems.push(`${route}: structure ${JSON.stringify(structure)}`);
      const { failing, uncertain } = await page.evaluate(measureContrast);
      for (const item of failing) problems.push(`${route}: contrast ${item.ratio}:1 < ${item.need}:1 for "${item.text}" (${item.color})`);
      for (const item of uncertain) {
        const sampled = await sampleGradientContrast(page, item);
        if (!sampled.pass) problems.push(`${route}: contrast over gradient ${sampled.worst}:1 < ${item.need}:1 for "${item.text}"`);
      }
    }
    expect(problems).toEqual([]);
  });
}

test("keyboard: every focusable element in the tab order shows a focus indicator and there is no trap", async ({ page }) => {
  const missing = [];
  const seen = [];
  for (let step = 0; step < 60; step++) {
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const style = getComputedStyle(element);
      const indicated = (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none";
      return { key: element.tagName + "|" + (element.getAttribute("aria-label") || element.textContent || "").trim().slice(0, 40), indicated };
    });
    if (!focus) continue;
    if (!focus.indicated) missing.push(focus.key);
    seen.push(focus.key);
  }
  expect(missing).toEqual([]);
  // Focus moved through many distinct elements: no keyboard trap on the dashboard.
  expect(new Set(seen).size).toBeGreaterThan(15);
});

const VIEWPORTS = [
  { label: "320px reflow (WCAG 1.4.10)", width: 320, height: 720 },
  { label: "iPad mini portrait", width: 768, height: 1024 },
  { label: "iPad Pro 12.9 portrait", width: 1024, height: 1366 },
  { label: "iPad Pro 12.9 landscape", width: 1366, height: 1024 },
];

for (const viewport of VIEWPORTS) {
  test(`${viewport.label}: no horizontal scrolling and 24x24 targets (WCAG 2.5.8) on every route`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const problems = [];
    for (const route of await allRoutes(page)) {
      await page.goto(route);
      await expect(page.locator("main#main-content")).toBeVisible();
      await expect(page.locator(".screen-loading")).toHaveCount(0); // D-507-02: an on-demand screen has loaded
      const overflow = await page.evaluate(() => document.scrollingElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) problems.push(`${route}: horizontal overflow ${overflow}px`);
      for (const target of await page.evaluate(findSmallTargets)) problems.push(`${route}: small target ${target}`);
    }
    expect(problems).toEqual([]);
  });
}

test("reduced motion: nothing moves or scales, and route changes keep a short fade as feedback (5.0.6.2 policy)", async ({ browser }) => {
  // Until 5.0.6.2 this test required every transition and animation to run for at most 0.02 s, which also removed the
  // opacity and colour feedback. 5.0.6.2 (MOTION-FOUNDATION-5.0.6.2.md) keeps the WCAG 2.3.3 guarantee, no movement,
  // and asserts the meaningful alternative instead: a short fade of at most 0.15 s.
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  expect(await page.evaluate(movingElements)).toEqual([]);

  // Sample the main element on every frame during a route change: it must never be displaced or scaled, its enter
  // animation must be the shared fade, and the fade must actually happen (opacity below 1 at some frame).
  const sampled = await page.evaluate(async source => {
    const motionOf = new Function("return " + source)();
    const link = [...document.querySelectorAll("nav a")].find(anchor => anchor.getAttribute("href") === "/assignments");
    link.click();
    const states = []; let lowest = 1; const animated = new Set();
    const end = performance.now() + 600;
    while (performance.now() < end) {
      const main = document.querySelector("main#main-content");
      if (main) { const motion = motionOf(main); states.push(motion); lowest = Math.min(lowest, Number(getComputedStyle(main).opacity)); }
      for (const animation of document.getAnimations()) for (const frame of animation.effect?.getKeyframes?.() ?? []) for (const key of ["transform", "translate", "scale"]) if (frame[key] && !/^(none|0px( 0px)?|1|calc\(.*\* 0\).*)$/.test(String(frame[key]))) animated.add(key + ":" + frame[key]);
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    return { states, lowest, animated: [...animated] };
  }, motionOf.toString());
  for (const state of sampled.states) expect(stationary(state), JSON.stringify(state)).toBe(true);
  expect(sampled.states.some(state => state.animation === "ns-enter" && state.animationDuration > 0 && state.animationDuration <= 0.15)).toBe(true);
  expect(sampled.lowest).toBeLessThan(1);
  expect(sampled.animated).toEqual([]);
  await context.close();
});
