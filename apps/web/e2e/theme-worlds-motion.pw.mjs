import { test, expect } from "./fixtures.mjs";

// Application 5.0.6.6 (initiative "5.0.6.5 Theme Worlds, Visual Evolution & Interaction Engine") journeys J170–J174 and
// 5.0.6.8 (unique Theme Worlds, D-5068-01/02) J170 (revised), J175 and J176; demo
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

// 5.0.6.8 (D-5068-01): a world may have its own shell (rail, top bar, cards), but never different content or order.
const structure = page => page.evaluate(() => ({
  nav: [...document.querySelectorAll(".sidebar .nav-link")].map(link => link.getAttribute("href")),
  cards: [...document.querySelectorAll(".dash-card .dash-card-head h2")].map(heading => heading.textContent),
  glance: [...document.querySelectorAll(".dash-glance a")].map(link => link.getAttribute("href")),
}));
const shell = page => page.evaluate(() => {
  const rail = document.querySelector(".sidebar").getBoundingClientRect(), bar = getComputedStyle(document.querySelector(".topbar"));
  return { railX: Math.round(rail.x), railWidth: Math.round(rail.width), railBackground: getComputedStyle(document.querySelector(".sidebar")).backgroundImage, barRadius: bar.borderTopLeftRadius, cardRadius: getComputedStyle(document.querySelector(".dash-card")).borderTopLeftRadius };
});
const chooseWorld = async (page, world) => {
  await page.evaluate(value => localStorage.setItem("northstar-theme", value), world);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", world);
  await expect(page.locator(".dash-card").first()).toBeVisible();
};

test("J170 every Theme World is its own NORTHSTAR (materials, shell, type) with the same content in the same order", async ({ page }) => {
  await page.goto("/");
  const seen = {};
  for (const world of WORLDS) {
    await chooseWorld(page, world);
    const look = await materials(page);
    for (const key of ["backdrop", "card", "display", "mark"]) expect(look[key], world + " " + key).not.toBe("");
    seen[world] = { look, shell: await shell(page), structure: await structure(page) };
  }
  expect(new Set(WORLDS.map(world => seen[world].look.backdrop)).size, "each world composes its own backdrop").toBe(WORLDS.length);
  expect(new Set(WORLDS.map(world => seen[world].look.card)).size, "card materials").toBeGreaterThanOrEqual(6);
  expect(new Set(WORLDS.map(world => JSON.stringify(seen[world].shell))).size, "each world has its own shell").toBe(WORLDS.length);
  expect(seen.ember.look.display, "Ember sets type in a serif").toMatch(/serif/);
  expect(seen.ember.look.mark, "Ember marks the selection with a bar").toMatch(/inset 3px 0/);
  expect(seen.nebula.look.backdrop, "Nebula draws a starfield").toMatch(/1\.3px/);
  expect(seen.nebula.shell.railWidth, "Nebula's orbit rail is slim").toBeLessThan(110);
  for (const world of ["ember", "frost", "light"]) expect(seen[world].shell.railX, world + " docks its sidebar to the edge").toBe(0);
  expect(seen.midnight.shell.railX, "Midnight's rail floats").toBe(12);
  expect(parseFloat(seen.glass.shell.barRadius), "Liquid Glass floats a capsule top bar").toBeGreaterThan(20);
  expect(seen.aurora.shell.railBackground, "Aurora has no rail panel").toBe("none");
  for (const world of WORLDS) expect(seen[world].structure, world + " keeps the content and its order").toEqual(seen.midnight.structure);
});

// Every shell in both iPad orientations: nothing scrolls sideways, the document never scrolls, every navigation item and
// the profile are on screen and at least 24 px (WCAG 2.5.8), on the busiest pages.
for (const viewport of [{ label: "landscape", width: 1194, height: 834 }, { label: "portrait", width: 834, height: 1194 }]) {
  test(`J176 ${viewport.label}: every world's shell fits the iPad, keeps targets usable and never scrolls the page itself`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(viewport);
    await page.goto("/");
    const problems = [];
    for (const world of WORLDS) {
      await chooseWorld(page, world);
      for (const route of ["/", "/assignments", "/courses/bio-112/overview", "/calendar", "/settings"]) {
        await page.goto(route);
        await page.locator(".sidebar .nav-link").first().waitFor();
        await page.waitForTimeout(500);
        const result = await page.evaluate(() => {
          const root = document.documentElement, out = [];
          if (root.scrollWidth > root.clientWidth) out.push("page scrolls sideways " + (root.scrollWidth - root.clientWidth) + "px");
          if (root.scrollHeight > root.clientHeight) out.push("page scrolls " + (root.scrollHeight - root.clientHeight) + "px");
          const scroll = document.querySelector(".scroll");
          if (scroll && scroll.scrollWidth > scroll.clientWidth + 1) out.push("content scrolls sideways " + (scroll.scrollWidth - scroll.clientWidth) + "px");
          for (const element of document.querySelectorAll(".sidebar .nav-link, .profile")) {
            const box = element.getBoundingClientRect();
            if (box.bottom > innerHeight + 0.5 || box.right > innerWidth + 0.5 || box.top < -0.5) out.push((element.textContent || element.className).trim().slice(0, 24) + " off screen");
            if (element.matches(".nav-link") && (box.width < 24 || box.height < 24)) out.push((element.textContent || "").trim().slice(0, 24) + " under 24px");
          }
          return out;
        });
        for (const problem of result) problems.push(`${world} ${route}: ${problem}`);
      }
    }
    expect(problems).toEqual([]);
  });
}

test("J175 a world's stylesheet is fetched only when chosen, every world is listed for offline use, and switching works offline", async ({ page }) => {
  const fetched = [];
  page.on("request", request => { const name = new URL(request.url()).pathname.match(/^\/assets\/(nebula|ember|glass|frost|aurora|light)-/)?.[1]; if (name) fetched.push(name); });
  await page.goto("/assignments");
  await page.locator(".assignment-row").first().waitFor();
  expect(fetched, "Midnight needs no world stylesheet").toEqual([]);
  // Every world file is named in index.html with an inert rel (precached by the service worker, never fetched by the browser).
  const listed = await page.evaluate(async () => [...new DOMParser().parseFromString(await (await fetch("/index.html")).text(), "text/html").querySelectorAll('link[rel="x-northstar-world"]')].map(link => link.dataset.world).sort());
  expect(listed).toEqual(["aurora", "ember", "frost", "glass", "light", "nebula"]);
  await chooseWorld(page, "nebula");
  expect(fetched).toEqual(["nebula"]);
  expect(await page.locator('link[rel="stylesheet"][data-world="nebula"]').count()).toBe(1);
  // Offline: the service worker has every world, so choosing one still restyles the app.
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.context().setOffline(true);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Ember", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "ember");
  await expect.poll(() => page.evaluate(() => Math.round(document.querySelector(".sidebar").getBoundingClientRect().x))).toBe(0);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector(".dash-glance, .page-intro h1") ?? document.body).fontFamily)).toMatch(/serif/);
  await page.context().setOffline(false);
});

test("J171 Settings previews draw each world's own materials, and choosing one reveals it from the card and persists", async ({ page }) => {
  await page.goto("/settings");
  // Settings and the world stylesheets load on demand (D-507-02, D-5068-02): wait for the gallery to be drawn.
  await expect(page.locator(".world-preview")).toHaveCount(7);
  await expect.poll(async () => new Set(await page.locator(".world-preview").evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundImage))).size, { message: "a preview never shows the page's world" }).toBe(7);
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
