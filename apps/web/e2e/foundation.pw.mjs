import { test, expect } from "./fixtures.mjs";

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

for (const theme of ["midnight", "light"]) {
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
