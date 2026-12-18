import { test, expect } from "./fixtures.mjs";
import { customize, card, cardAction, titles, waitSaved } from "./dashboard-helpers.mjs";
import { motionOf, stationary } from "./motion-helpers.mjs";

// NORTHSTAR 5.0.6 (mini-phase 5.0.6.2) visual and motion foundation journeys J148+. Demo workspace, real production
// build. docs/5.0.6/DESIGN-SYSTEM-5.0.6.2.md, MOTION-FOUNDATION-5.0.6.2.md, IPAD-AND-PWA-5.0.6.2.md.
const TONES = ["blue", "violet", "teal", "amber", "rose", "slate"];
const LANDSCAPE = { width: 1194, height: 834 };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("northstar-e2e-clean") !== "1") { localStorage.clear(); sessionStorage.setItem("northstar-e2e-clean", "1"); }
  });
});

/** The rendered colour of one viewport pixel, read back from a real screenshot (backgrounds may be gradients or translucent). */
async function pixel(page, x, y) {
  const png = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } });
  return page.evaluate(async base64 => {
    const image = new Image(); image.src = "data:image/png;base64," + base64; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = 1; canvas.height = 1;
    const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, png.toString("base64"));
}
const luminance = rgb => rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const channels = text => text.trim().split(/\s+/).map(Number);

for (const theme of ["midnight", "nebula", "ember", "glass", "frost", "aurora", "light"]) {
  test(`J148 ${theme}: all six personal course colours reach 3:1 as the card stripe and the course heading icon (WCAG 1.4.11), and the stored colour is unchanged`, async ({ page }) => {
    await page.setViewportSize(LANDSCAPE);
    await page.addInitScript(value => localStorage.setItem("northstar-theme", value), theme);
    await page.goto("/courses");
    const card = page.locator(".course-card").first();
    await expect(card).toBeVisible();
    const id = await card.getAttribute("data-course-id");
    const box = await card.boundingBox();
    const cardSurface = await pixel(page, box.x + 10, box.y + box.height / 2);
    const results = {};
    for (const tone of TONES) {
      const stripe = await card.evaluate((el, value) => { el.classList.add("course-tone", "tone-" + value); return getComputedStyle(el).getPropertyValue("--tone"); }, tone);
      await card.evaluate((el, value) => el.classList.remove("tone-" + value), tone);
      results[tone] = { stripe: ratio(channels(stripe), cardSurface) };
    }
    await page.goto("/courses/" + encodeURIComponent(id) + "/overview");
    const heading = page.locator(".page-intro h1");
    await expect(heading).toBeVisible();
    const headingBox = await heading.boundingBox();
    const pageSurface = await pixel(page, headingBox.x - 4, headingBox.y + headingBox.height / 2);
    for (const tone of TONES) {
      const icon = await heading.evaluate((el, value) => { el.className = "course-tone-text tone-" + value; return getComputedStyle(el.querySelector("svg")).color; }, tone);
      results[tone].icon = ratio(icon.match(/\d+/g).slice(0, 3).map(Number), pageSurface);
    }
    for (const tone of TONES) {
      expect(results[tone].stripe, `${theme} ${tone} stripe`).toBeGreaterThanOrEqual(3);
      expect(results[tone].icon, `${theme} ${tone} icon`).toBeGreaterThanOrEqual(3);
    }
    // The theme only changes the shade drawn; nothing was written to the personal appearance store.
    expect(await page.evaluate(() => localStorage.getItem("northstar-5-appearance-v1"))).toBeNull();
  });
}

// ---- 5.0.6.2 motion foundation (MOTION-FOUNDATION-5.0.6.2.md) -----------------------------------------------------------

/** Records every Web Animation the page starts (element, keyframes, timing), so a glide is observed even after it ends. */
async function recordAnimations(page) {
  await page.addInitScript(() => {
    window.__animations = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      window.__animations.push({ widget: this.getAttribute("data-widget-id"), keyframes: JSON.parse(JSON.stringify(keyframes)), duration: options?.duration, easing: options?.easing });
      return original.call(this, keyframes, options);
    };
  });
}
const animations = page => page.evaluate(() => window.__animations.splice(0));
/** Waits until no card glide is running (a pointer aimed at a card mid-glide would land beside it). */
const glidesSettled = page => page.waitForFunction(() => !document.getAnimations().some(animation => animation.id === "ns-flip" && animation.playState === "running"));

test("J149 course tabs: the course header stays in place, only the tab panel enters, and the selection pill glides to the new tab", async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
  await page.goto("/courses/bio-112/overview");
  const tabs = page.getByRole("navigation", { name: "Course sections" });
  await expect(tabs).toHaveClass(/indicator-ready/);
  const before = await tabs.evaluate(element => ({ x: element.style.getPropertyValue("--seg-x"), transition: getComputedStyle(element, "::before").transitionProperty }));
  expect(before.transition).toContain("translate");
  await page.evaluate(() => { document.querySelector("main#main-content").dataset.marker = "same-page"; });
  await tabs.getByRole("link", { name: "Grades" }).click();
  await expect(page).toHaveURL(/\/courses\/bio-112\/grades$/);
  // Same <main> element (not re-mounted): the header did not re-enter.
  await expect(page.locator("main#main-content")).toHaveAttribute("data-marker", "same-page");
  // The tab panel entered with the shared animation and a real offset.
  // Polled: under load the panel can be replaced between locating and reading it (a detached node reads as empty styles).
  await expect.poll(() => page.locator(".course-tab-panel").evaluate(element => ({ name: getComputedStyle(element).animationName, y: getComputedStyle(element).getPropertyValue("--ns-enter-y").trim() }))).toEqual({ name: "ns-enter", y: "6px" });
  // The pill moved under "Grades" and matches its box.
  const placed = await tabs.evaluate(element => { const active = element.querySelector(".active"); return { x: parseFloat(element.style.getPropertyValue("--seg-x")), w: parseFloat(element.style.getPropertyValue("--seg-w")), left: active.offsetLeft, width: active.offsetWidth }; });
  expect(placed.x).toBe(placed.left);
  expect(placed.w).toBe(placed.width);
  expect(String(placed.x)).not.toBe(before.x.replace("px", ""));
  // Press feedback with normal motion: a held tab shrinks slightly (reduced motion dims instead, J151).
  const notes = tabs.getByRole("link", { name: "Notes" });
  const box = await notes.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => notes.evaluate(element => getComputedStyle(element).scale)).toBe("0.97");
  await page.mouse.up();
  // A different course is a different page and re-enters as a whole.
  await page.goto("/courses/eng-204/overview");
  await expect(page.locator("main#main-content")).not.toHaveAttribute("data-marker", "same-page");
});

test("J150 Dashboard Studio: cards glide with a spring to their new places after a menu move, an undo and a pointer drag", async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
  await recordAnimations(page);
  await page.goto("/");
  await customize(page);
  await animations(page);
  const start = await titles(page);
  await cardAction(page, start[1], "Move earlier");
  await expect.poll(async () => (await titles(page))[0]).toBe(start[1]);
  let glides = (await animations(page)).filter(item => item.widget);
  expect(glides.length).toBeGreaterThanOrEqual(2); // the moved card and the one it passed
  for (const glide of glides) {
    expect(glide.keyframes[0].translate).toMatch(/^-?\d+(\.\d+)?px -?\d+(\.\d+)?px$/);
    expect(glide.keyframes.at(-1).translate).toBe("0px 0px");
    expect(glide.easing).toMatch(/^linear\(/); // the sampled damped spring (Chromium supports linear())
    expect(glide.duration).toBe(320);
  }
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => titles(page)).toEqual(start);
  expect((await animations(page)).filter(item => item.widget && item.keyframes[0].translate).length).toBeGreaterThanOrEqual(2);
  // Pointer drag of the first card onto the third: the dropped card glides from under the pointer, not from its old slot.
  await page.locator("main").evaluate(element => element.scrollTo(0, 0));
  await glidesSettled(page);
  const first = start[0];
  const grip = await page.getByRole("button", { name: new RegExp("^Move " + first + ", position 1 ") }).boundingBox();
  const target = await page.locator(".dash-card").nth(2).boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 4, grip.y + 3);
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
  const id = await page.locator(".dash-card").first().getAttribute("data-widget-id");
  const dragged = page.locator(`[data-widget-id="${id}"]`);
  const grid = page.locator(".dash-grid");
  // Where the card is drawn under the pointer at the moment of release, relative to the grid (the page may scroll
  // afterwards: the moved card's handle takes focus and is scrolled into view).
  const at = async () => { const [card, box] = [await dragged.boundingBox(), await grid.boundingBox()]; return { x: card.x - box.x, y: card.y - box.y }; };
  const drawn = await at();
  await page.mouse.up();
  await expect.poll(async () => (await titles(page)).indexOf(first)).toBe(2);
  await glidesSettled(page);
  const slot = await at();
  glides = (await animations(page)).filter(item => item.widget === id && item.keyframes[0].translate);
  expect(glides).toHaveLength(1);
  const [dx, dy] = glides[0].keyframes[0].translate.split(" ").map(parseFloat);
  // The glide starts exactly where the card was released (not from its old slot) and ends in its new slot.
  expect(Math.abs(dx - (drawn.x - slot.x))).toBeLessThanOrEqual(2);
  expect(Math.abs(dy - (drawn.y - slot.y))).toBeLessThanOrEqual(2);
  await waitSaved(page);
});

test("J151 reduced motion: tab changes, card moves and presses never move or scale; fades and a dimmed press remain", async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await recordAnimations(page);
  await page.goto("/courses/bio-112/overview");
  const tabs = page.getByRole("navigation", { name: "Course sections" });
  await tabs.getByRole("link", { name: "Work" }).click();
  await expect(page.locator(".course-workspace")).toHaveAttribute("data-course-tab", "work");
  const panel = await page.locator(".course-tab-panel").evaluate(motionOf);
  expect(panel.animation).toBe("ns-enter");
  expect(panel.animationDuration).toBeLessThanOrEqual(0.15);
  expect(stationary(panel), JSON.stringify(panel)).toBe(true);
  expect(await tabs.evaluate(element => getComputedStyle(element, "::before").transitionProperty.split(",").map(value => value.trim()).filter(value => ["translate", "width", "all"].includes(value)))).toEqual([]);
  // Press feedback: a held button dims instead of shrinking.
  const button = tabs.getByRole("link", { name: "Grades" });
  const box = await button.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // The dim is itself a short opacity fade, so poll while the button is held.
  await expect.poll(() => button.evaluate(element => ({ scale: getComputedStyle(element).scale, opacity: getComputedStyle(element).opacity }))).toEqual({ scale: "1", opacity: "0.8" });
  await page.mouse.up();
  // Dashboard: a menu move settles with opacity only.
  await page.goto("/");
  await customize(page);
  await animations(page);
  const start = await titles(page);
  await cardAction(page, start[1], "Move earlier");
  await expect.poll(async () => (await titles(page))[0]).toBe(start[1]);
  const settles = (await animations(page)).filter(item => item.widget);
  expect(settles.length).toBeGreaterThanOrEqual(2);
  for (const settle of settles) {
    expect(settle.keyframes.flatMap(frame => Object.keys(frame))).toEqual(["opacity", "opacity"]);
    expect(settle.duration).toBeLessThanOrEqual(150);
  }
});

test("J152 motion never blocks input: a card can be dragged and its controls used while cards are still gliding", async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
  await page.goto("/");
  await customize(page);
  const start = await titles(page);
  await cardAction(page, start[2], "Move earlier");
  // Immediately (glides still running): open the next card's menu and move it; then start a drag at once.
  await cardAction(page, start[3], "Move earlier");
  await expect.poll(async () => (await titles(page)).indexOf(start[3])).toBe(2);
  const grip = await page.getByRole("button", { name: /^Move .*, position 1 / }).boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  // Starting a drag finishes every running glide, so the drag measures the real layout.
  const running = await page.evaluate(() => document.getAnimations().filter(animation => animation.id === "ns-flip" && animation.playState === "running").length);
  expect(running).toBe(0);
  await page.mouse.up();
  await expect(card(page, start[3])).toHaveCount(1);
});

// ---- 5.0.6.2 iPad, Safari and PWA (IPAD-AND-PWA-5.0.6.2.md). Chromium emulation of iPad Pro 11-inch sizes, not a physical
// iPad. Chromium cannot emulate safe-area insets, so J153 sets the --sa-* variables that carry env(safe-area-inset-*).
const PORTRAIT = { width: 834, height: 1194 };
const NAV = ["Overview", "Assignments", "Courses", "Calendar", "Study Lab", "Gradebook", "Review Center", "Resources", "AI Workspace", "Settings"];

test("J153 installed-PWA safe areas: the top bar, sidebar, sheets and notifications clear the status bar, and content clears the Home indicator", async ({ page }) => {
  for (const viewport of [LANDSCAPE, PORTRAIT]) {
    await page.setViewportSize(viewport);
    await page.goto("/assignments");
    await page.evaluate(() => { document.documentElement.style.setProperty("--sa-t", "24px"); document.documentElement.style.setProperty("--sa-b", "20px"); });
    await page.waitForFunction(() => document.getAnimations().every(animation => animation.playState !== "running")); // the page enter animation offsets <main> while it runs
    const layout = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const scroll = document.querySelector(".scroll");
      return { topbar: box(".topbar").top, brand: box(".brand").top, settings: box('.side-bottom a[href="/settings"]').bottom, scrollBottom: box(".scroll").bottom, scrollPadding: getComputedStyle(scroll).paddingBottom, height: innerHeight };
    });
    expect(layout.topbar).toBeGreaterThanOrEqual(24);
    expect(layout.brand).toBeGreaterThanOrEqual(24);
    expect(layout.settings).toBeLessThanOrEqual(layout.height - 20);
    expect(layout.scrollPadding).toBe("20px");
    expect(Math.round(layout.scrollBottom)).toBe(layout.height); // the scroll area ends exactly at the screen edge: nothing hidden below it
    await page.getByRole("button", { name: /^Open notifications/ }).click();
    await page.waitForFunction(() => document.getAnimations().every(animation => animation.playState !== "running"));
    expect((await page.locator(".notification-panel").boundingBox()).y).toBeGreaterThanOrEqual(24 + 58 - 1);
    await page.keyboard.press("Escape");
    // A Dashboard Studio sheet (fixed to the whole screen): its heading clears the status bar.
    await page.goto("/");
    await page.evaluate(() => { document.documentElement.style.setProperty("--sa-t", "24px"); document.documentElement.style.setProperty("--sa-b", "20px"); });
    await customize(page);
    await page.getByRole("button", { name: "Add card" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().every(animation => animation.playState !== "running"));
    expect((await sheet.getByRole("heading").first().boundingBox()).y).toBeGreaterThanOrEqual(24);
    await page.keyboard.press("Escape");
  }
});

test("J154 iPad portrait: a compact rail with every destination named, a one-line top bar, no horizontal scroll; landscape keeps the full sidebar", async ({ page }) => {
  await page.setViewportSize(PORTRAIT);
  await page.goto("/");
  const rail = await page.locator(".sidebar").boundingBox();
  expect(rail.width).toBeLessThanOrEqual(120); // was 205 px; narrow enough to give content room, wide enough to keep Dashboard Studio at its spec’d 2 portrait columns
  for (const name of NAV) await expect(page.getByRole("link", { name: new RegExp("^" + name), exact: false }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /NORTHSTAR/ })).toHaveCount(1); // brand link keeps its accessible name
  const bar = await page.evaluate(() => {
    const items = [...document.querySelectorAll(".topbar .crumb, .topbar .top-actions > *")].filter(element => element.getClientRects().length);
    const tops = items.map(element => { const r = element.getBoundingClientRect(); return Math.round(r.top + r.height / 2); });
    return { height: document.querySelector(".topbar").getBoundingClientRect().height, spread: Math.max(...tops) - Math.min(...tops), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(bar.height).toBeLessThanOrEqual(66);
  expect(bar.spread).toBeLessThanOrEqual(4); // every top-bar item on one line
  expect(bar.overflow).toBeLessThanOrEqual(0);
  // Navigation works from the rail.
  await page.getByRole("link", { name: /^Calendar/ }).first().click();
  await expect(page).toHaveURL(/\/calendar$/);
  await page.setViewportSize(LANDSCAPE);
  // Landscape: the full rail (Experience Transformation: a floating rail, 12 px from the edges, in the 240 px column).
  const full = await page.locator(".sidebar").boundingBox();
  expect(full.width).toBe(228);
  expect(full.x).toBe(12);
  await expect(page.locator(".semester")).toBeVisible();
});

test("J155 Assignments filters: every filter stays visible and usable in portrait and landscape, with no horizontal overflow", async ({ page }) => {
  for (const viewport of [PORTRAIT, LANDSCAPE]) {
    await page.setViewportSize(viewport);
    await page.goto("/assignments");
    const toolbar = page.locator(".assignment-toolbar");
    const fit = await toolbar.evaluate(element => ({ scroll: element.scrollWidth, client: element.clientWidth, outside: [...element.children].filter(child => { const r = child.getBoundingClientRect(), p = element.getBoundingClientRect(); return r.right > p.right + 0.5 || r.left < p.left - 0.5; }).length }));
    expect(fit.scroll).toBeLessThanOrEqual(fit.client);
    expect(fit.outside).toBe(0);
    const search = await page.getByLabel("Search assignments").boundingBox();
    expect(search.width).toBeGreaterThanOrEqual(90); // the search field is never squeezed to a sliver
    for (const label of ["Filter by personal status", "Filter by official status"]) await expect(page.getByLabel(label)).toBeVisible();
    await page.getByLabel("Search assignments").fill("outline");
    await expect(page.locator(".assignment-row, .assignment-card, article").filter({ hasText: /outline/i }).first()).toBeVisible();
  }
});

test("J156 Safari dynamic toolbars: the scroll area always ends at the visible bottom edge as the viewport height changes", async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
  await page.goto("/assignments");
  for (const height of [834, 760, 700, 834]) {
    await page.setViewportSize({ width: LANDSCAPE.width, height });
    await expect.poll(() => page.evaluate(() => Math.round(document.querySelector(".scroll").getBoundingClientRect().bottom))).toBe(height);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight)).toBeLessThanOrEqual(0);
  }
  // A notice above the content (storage warning, restore alert, verification banner) takes its height from the scroll
  // area, never from below the screen (the qualification O-2 build caught this: its banner pushed content 52 px off-screen).
  await page.evaluate(() => { const notice = document.createElement("div"); notice.className = "storage-warning"; notice.style.height = "52px"; notice.dataset.test = "notice"; document.querySelector(".main").prepend(notice); });
  expect(await page.evaluate(() => Math.round(document.querySelector(".scroll").getBoundingClientRect().bottom))).toBe(834);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight)).toBeLessThanOrEqual(0);
  // The shell height is declared in dynamic viewport units (with a 100vh fallback for older engines).
  const declared = await page.evaluate(() => [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]).filter(rule => rule.selectorText === ".main").map(rule => rule.style.height).join(" "));
  expect(declared).toContain("100dvh");
});

test("J157 Home Screen and offline: PNG icons and a maskable icon are declared and served, and the self-hosted fonts render after an offline reload", async ({ page, context }) => {
  const external = [];
  page.on("request", request => { if (/fonts\.(googleapis|gstatic)\.com/.test(request.url())) external.push(request.url()); });
  await page.goto("/");
  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  expect(touchIcon).toBe("/apple-touch-icon.png");
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest.icons).toEqual(expect.arrayContaining([
    expect.objectContaining({ src: "./icon-192.png", sizes: "192x192", type: "image/png" }),
    expect.objectContaining({ src: "./icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }),
  ]));
  for (const [path, size] of [["/apple-touch-icon.png", 180], ["/icon-192.png", 192], ["/icon-512.png", 512]]) {
    const response = await page.request.get(path);
    expect(response.headers()["content-type"]).toContain("image/png");
    const bytes = await response.body();
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([size, size]); // PNG IHDR width and height
  }
  // Fonts: served from this origin, precached by the service worker, and used after an offline reload.
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => new URL(request.url).pathname)))).flat());
  expect(cached).toEqual(expect.arrayContaining(["/fonts/dm-sans-latin.woff2", "/fonts/manrope-latin.woff2", "/fonts/dm-mono-400-latin.woff2", "/fonts/dm-mono-500-latin.woff2", "/apple-touch-icon.png"]));
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)!$/ })).toBeVisible();
  const fonts = await page.evaluate(async () => { await document.fonts.ready; await Promise.all(["600 16px 'DM Sans'", "700 16px Manrope", "400 12px 'DM Mono'"].map(font => document.fonts.load(font))); return [...document.fonts].filter(face => face.status === "loaded").map(face => face.family.replaceAll('"', "") + " " + face.weight); });
  expect(fonts).toEqual(expect.arrayContaining(["DM Sans 400 700", "Manrope 400 800", "DM Mono 400"]));
  await context.setOffline(false);
  expect(external).toEqual([]);
});

// ---- Experience Transformation: Theme Worlds (docs/5.0.6/DESIGN-LANGUAGE.md) ------------------------------------------
test("J158 Theme Worlds: Settings shows a live preview of every world; choosing one restyles the whole app, persists, and never touches academic data", async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
  await page.goto("/settings");
  const gallery = page.getByRole("group", { name: "Workspace theme" });
  const names = ["Midnight", "Nebula", "Ember", "Liquid Glass", "Frost", "Aurora", "Light"];
  for (const name of names) await expect(gallery.getByRole("button", { name, exact: true })).toBeVisible();
  await expect(gallery.getByRole("button", { name: "Midnight", exact: true })).toHaveAttribute("aria-pressed", "true");
  // Each preview renders in its own world (its own tokens), so the seven previews differ from one another.
  const previews = await page.locator(".world-preview").evaluateAll(list => list.map(el => getComputedStyle(el).backgroundColor));
  expect(new Set(previews).size).toBe(names.length);
  const academic = await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"));
  const appBackground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const midnight = await appBackground();
  await gallery.getByRole("button", { name: "Aurora", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "aurora");
  await expect(page.locator(".app")).toHaveAttribute("data-theme", "aurora");
  await expect(gallery.getByRole("button", { name: "Aurora", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await appBackground()).not.toBe(midnight);
  // Persists across a reload, in the personal appearance store; academic data is byte-for-byte unchanged.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "aurora");
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem("northstar-5-appearance-v1"))).theme).toBe("aurora");
  expect(await page.evaluate(() => localStorage.getItem("northstar-5-academic-demo-v1"))).toBe(academic);
  // A light world switches the browser's colour scheme too.
  await page.getByRole("group", { name: "Workspace theme" }).getByRole("button", { name: "Frost", exact: true }).click();
  // The change runs inside a view transition (a cross-fade), so it lands a frame or two after the click.
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("light");
  await page.goto("/");
  await expect(page.locator(".app")).toHaveAttribute("data-theme", "frost");
});
