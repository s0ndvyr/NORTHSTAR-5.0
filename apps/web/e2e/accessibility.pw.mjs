import { test, expect } from "@playwright/test";
import { ROUTES, findSmallTargets, measureContrast, sampleGradientContrast } from "./contrast-shared.mjs";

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

for (const theme of ["midnight", "light"]) {
  test(`${theme} theme: names, structure and WCAG AA text contrast on every route`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.evaluate(value => localStorage.setItem("northstar-theme", value), theme);
    const problems = [];
    for (const route of await allRoutes(page)) {
      await page.goto(route);
      await expect(page.locator("main#main-content")).toBeVisible();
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
      const overflow = await page.evaluate(() => document.scrollingElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) problems.push(`${route}: horizontal overflow ${overflow}px`);
      for (const target of await page.evaluate(findSmallTargets)) problems.push(`${route}: small target ${target}`);
    }
    expect(problems).toEqual([]);
  });
}

test("reduced motion: no transition or animation runs when the user asks for reduced motion", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  const moving = await page.evaluate(() => [...document.querySelectorAll("*")].filter(element => {
    const style = getComputedStyle(element);
    const longest = Math.max(...style.transitionDuration.split(",").map(parseFloat), ...style.animationDuration.split(",").map(parseFloat));
    return longest > 0.02;
  }).map(element => element.tagName + "." + element.className).slice(0, 10));
  expect(moving).toEqual([]);

  // framer-motion animates through JavaScript/Web Animations, which the CSS check above cannot see. Sample the main
  // element's transform and the running animations during a route change: with MotionConfig reducedMotion="user" no
  // transform may move. (The offline qualification bundle replaces framer-motion with a stand-in that never animates,
  // so this assertion is only meaningful with the real library in CI; see F-2.)
  const sampled = await page.evaluate(async () => {
    const link = [...document.querySelectorAll("nav a")].find(anchor => anchor.getAttribute("href") === "/assignments");
    link.click();
    const transforms = new Set();
    const animated = new Set();
    const end = performance.now() + 600;
    while (performance.now() < end) {
      const main = document.querySelector("main#main-content");
      if (main) transforms.add(getComputedStyle(main).transform);
      for (const animation of document.getAnimations()) {
        for (const frame of animation.effect?.getKeyframes?.() ?? []) if (frame.transform && frame.transform !== "none") animated.add(String(frame.transform));
      }
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    return { transforms: [...transforms], animated: [...animated] };
  });
  expect(sampled.transforms.filter(value => value !== "none" && value !== "matrix(1, 0, 0, 1, 0, 0)")).toEqual([]);
  expect(sampled.animated).toEqual([]);
  await context.close();
});
