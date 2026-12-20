import { test, expect } from "./fixtures.mjs";

// Application 5.0.6.6 (initiative "5.0.6.5 Theme Worlds, Visual Evolution & Interaction Engine") journeys J170–J174, demo
// workspace, real production build, iPad Pro 11 landscape. docs/5.0.6/THEME-WORLDS-5.0.6.6.md, MOTION-5.0.6.6.md.
const WORLDS = ["midnight", "nebula", "ember", "glass", "frost", "aurora", "light"];

test.use({ viewport: { width: 1194, height: 834 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
});

const materials = page => page.evaluate(() => {
  const css = (selector, property) => { const element = document.querySelector(selector); return element ? getComputedStyle(element).getPropertyValue(property) : ""; };
  return {
    backdrop: css("body", "background-image"), rail: css(".sidebar", "background-image"), card: css(".dash-card", "background-image"),
    display: css(".dash-hello h1", "font-family"), mark: css(".sidebar nav", "--ns-mat-nav-mark").trim(),
  };
});

test("J170 every Theme World has its own materials (backdrop, rail, cards, selection, type) while the layout stays identical", async ({ page }) => {
  const seen = {};
  for (const world of WORLDS) {
    await page.evaluate(value => localStorage.setItem("northstar-theme", value), world).catch(() => null);
    await page.goto("/");
    await page.evaluate(value => localStorage.setItem("northstar-theme", value), world);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", world);
    await expect(page.locator(".dash-card").first()).toBeVisible();
    const look = await materials(page);
    for (const value of Object.values(look)) expect(value).not.toBe("");
    // Academic geometry is world-independent: the rail, the greeting and the first card sit in the same place.
    const boxes = await page.evaluate(() => [".sidebar", ".dash-head", ".dash-card"].map(selector => { const r = document.querySelector(selector).getBoundingClientRect(); return [Math.round(r.x), Math.round(r.width)]; }));
    seen[world] = { look, boxes };
  }
  const backdrops = new Set(WORLDS.map(world => seen[world].look.backdrop));
  expect(backdrops.size, "each world composes its own backdrop").toBe(WORLDS.length);
  expect(new Set(WORLDS.map(world => seen[world].look.card)).size, "card materials").toBeGreaterThanOrEqual(6);
  expect(seen.ember.look.display, "Ember sets type in a serif").toMatch(/serif/);
  expect(seen.ember.look.display).not.toBe(seen.midnight.look.display);
  expect(seen.ember.look.mark, "Ember marks the selection with a bar").toMatch(/inset 3px 0/);
  expect(seen.nebula.look.backdrop, "Nebula draws a starfield").toMatch(/1\.3px/);
  for (const world of WORLDS) expect(seen[world].boxes, world + " keeps the layout").toEqual(seen.midnight.boxes);
});

test("J171 Settings previews draw each world's own materials, and choosing one reveals it from the card and persists", async ({ page }) => {
  await page.goto("/settings");
  const previews = await page.locator(".world-preview").evaluateAll(nodes => nodes.map(node => ({ theme: node.dataset.theme, background: getComputedStyle(node).backgroundImage })));
  expect(previews).toHaveLength(7);
  expect(new Set(previews.map(item => item.background)).size, "a preview never shows the page's world").toBe(7);
  const reveal = page.evaluate(() => new Promise(resolve => {
    const seen = new MutationObserver(() => { if (document.documentElement.classList.contains("world-reveal")) { seen.disconnect(); resolve(getComputedStyle(document.documentElement).getPropertyValue("--vt-r")); } });
    seen.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    setTimeout(() => resolve("none"), 3000);
  }));
  await page.getByRole("button", { name: "Aurora", exact: true }).click();
  expect(await reveal, "the new world grows from the chosen card").toMatch(/px$/);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "aurora");
  await expect(page.locator("html")).not.toHaveClass(/world-reveal/, { timeout: 3000 });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "aurora");
  await expect(page.getByRole("button", { name: "Aurora", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("J172 the navigation selection is one mark that glides to the chosen item; Settings, outside the list, draws its own", async ({ page }) => {
  const documentOverflow = () => page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
  await page.goto("/assignments");
  await page.waitForTimeout(1500);
  expect(await documentOverflow(), "after the first page enters").toBeLessThanOrEqual(0);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(nav).toHaveClass(/has-indicator/);
  const markOver = name => page.evaluate(label => {
    const navElement = document.querySelector(".sidebar nav");
    const link = [...navElement.querySelectorAll(".nav-link")].find(item => item.textContent.startsWith(label));
    const style = getComputedStyle(navElement);
    return { y: parseFloat(style.getPropertyValue("--seg-y")), top: link.offsetTop, h: parseFloat(style.getPropertyValue("--seg-h")), height: link.offsetHeight, linkBackground: getComputedStyle(link).backgroundImage };
  }, name);
  let mark = await markOver("Overview");
  expect(mark.y).toBe(mark.top);
  expect(mark.h).toBe(mark.height);
  expect(mark.linkBackground, "the active link is clear while the mark is placed").toBe("none");
  await nav.getByRole("link", { name: /^Calendar/ }).click();
  await expect(page).toHaveURL(/\/calendar/);
  await expect.poll(async () => { const m = await markOver("Calendar"); return m.y === m.top; }).toBe(true);
  const moving = await page.evaluate(() => getComputedStyle(document.querySelector(".sidebar nav"), "::before").transitionProperty);
  expect(moving).toContain("translate");
  // 5.0.6.7: the glide runs while the new page enters (translated); that must never leave the document itself scrollable
  // (GitHub run 50604399176, J156: 3-7 px of stale overflow until .main clipped its content).
  for (const name of ["Study Lab", "Courses", "Assignments", "Overview"]) {
    await nav.getByRole("link", { name: new RegExp("^" + name) }).click();
    await page.waitForTimeout(900);
    expect(await documentOverflow(), name).toBeLessThanOrEqual(0);
  }
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(nav).not.toHaveClass(/has-indicator/);
  await expect(page.locator(".side-bottom .nav-link.active")).toHaveCSS("box-shadow", /inset/);
});

test("J173 the glance row under the greeting shows missing work and deadlines with the Assignments numbers and opens each view", async ({ page }) => {
  await page.goto("/assignments");
  const tile = label => page.locator(".cw-stat", { hasText: label }).locator("strong");
  const expected = { missing: await tile("Missing").innerText(), week: await tile("Due This Week").innerText() };
  await page.goto("/");
  const glance = page.getByRole("navigation", { name: "Your work at a glance" });
  await expect(glance.getByRole("link")).toHaveCount(4);
  await expect(glance.getByRole("link", { name: expected.missing + " missing" })).toBeVisible();
  await expect(glance.getByRole("link", { name: expected.week + " due this week" })).toBeVisible();
  if (Number(expected.missing) > 0) await expect(glance.getByRole("link", { name: /missing$/ })).toHaveClass(/tone-danger/);
  await expect(glance.getByRole("link", { name: /overdue$/ })).toHaveAttribute("href", "/assignments?view=overdue");
  await glance.getByRole("link", { name: /missing$/ }).click();
  await expect(page).toHaveURL(/\/assignments\?view=missing$/);
  await expect(page.getByRole("combobox", { name: "Show status" })).toHaveValue("missing");
});

test("J174 counted numbers roll to their new value, settle exactly, and with reduced motion change at once without moving", async ({ browser }) => {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const context = await browser.newContext({ viewport: { width: 1194, height: 834 }, reducedMotion });
    const page = await context.newPage();
    await page.goto("/assignments");
    const count = page.locator(".cw-stat", { hasText: "Missing" }).locator("data.ns-count");
    await expect(count).toHaveAttribute("value", /^\d+$/);
    const before = Number(await count.getAttribute("value"));
    // Marking a not-started assignment missing (your own status) adds one to the Missing tile.
    await page.locator(".assignment-actions select").filter({ has: page.locator("option:checked", { hasText: /Not started/ }) }).first().selectOption("missing");
    const frames = await page.evaluate(() => document.getAnimations().flatMap(animation => animation.effect?.target?.matches?.("data.ns-count") ? animation.effect.getKeyframes().flatMap(frame => Object.keys(frame)) : []));
    await expect(count).toHaveText(String(before + 1));
    await expect(count).toHaveAttribute("value", String(before + 1));
    if (reducedMotion === "reduce") expect(frames.filter(key => key === "translate" || key === "transform"), "nothing moves with reduced motion").toEqual([]);
    else expect(frames, "the new number rolls in").toContain("translate");
    await context.close();
  }
});
