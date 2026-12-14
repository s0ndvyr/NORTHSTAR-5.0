// Records computed colour properties of every rendered element on each screen, in Midnight and Light.
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs");
const [dist, out] = process.argv.slice(2);
const ROUTES = ["/", "/assignments", "/assignments/a-bio-06", "/courses", "/courses/bio-112/overview", "/courses/bio-112/work", "/courses/bio-112/calendar", "/courses/bio-112/grades", "/courses/bio-112/materials", "/courses/bio-112/notes", "/calendar", "/calendar?view=month", "/calendar?view=agenda", "/study", "/gradebook", "/review", "/resources", "/settings", "/settings/developer", "/integrations/canvas", "/ai"];
const PROPS = ["color", "background-color", "background-image", "border-top-color", "border-right-color", "border-bottom-color", "border-left-color", "outline-color", "box-shadow", "fill", "stroke", "text-decoration-color"];
(async () => {
  const srv = spawn("node", ["node_modules/.bin/vite", "preview", "--outDir", dist, "--port", "4199", "--strictPort", "--host", "127.0.0.1"], { cwd: process.cwd(), stdio: "ignore" });
  for (let i = 0; i < 80; i++) { try { if ((await fetch("http://127.0.0.1:4199/")).ok) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
  const browser = await chromium.launch();
  const result = {};
  for (const theme of ["midnight", "light"]) {
    const ctx = await browser.newContext({ viewport: { width: 1194, height: 834 }, reducedMotion: "reduce" });
    await ctx.addInitScript(t => { localStorage.setItem("northstar-theme", t); }, theme);
    const page = await ctx.newPage();
    const capture = async key => {
      await page.waitForTimeout(350);
      result[theme + " " + key] = await page.evaluate(props => {
        const rows = [];
        const all = document.querySelectorAll("body *");
        let i = 0;
        for (const el of all) {
          if (el.closest("svg") && el.tagName !== "svg") continue;
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden") continue;
          const tag = el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : "");
          rows.push([i++, tag, props.map(p => cs.getPropertyValue(p))]);
        }
        return rows;
      }, PROPS);
    };
    for (const route of ROUTES) { await page.goto("http://127.0.0.1:4199" + route); await capture(route); }
    await page.goto("http://127.0.0.1:4199/"); await page.getByRole("button", { name: /Customize/ }).first().click(); await capture("customize");
    await page.goto("http://127.0.0.1:4199/"); await page.keyboard.press("Control+k"); await capture("palette");
    await page.goto("http://127.0.0.1:4199/"); await page.getByRole("button", { name: /Open notifications/ }).click(); await capture("notifications");
    await page.goto("http://127.0.0.1:4199/assignments"); await page.getByRole("button", { name: /New assignment/ }).click(); await capture("assignment-editor");
    await ctx.close();
  }
  fs.writeFileSync(out, JSON.stringify({ props: PROPS, result }));
  await browser.close(); srv.kill();
  console.log("screens", Object.keys(result).length);
})().catch(e => { console.error(String(e).slice(0, 300)); process.exit(1); });
