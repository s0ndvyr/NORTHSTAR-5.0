// Records the COMPLETE computed style and box of every rendered element on 21 routes and 4 overlays, in two worlds, so a
// CSS refactor can be proven to change nothing (identical snapshots) or shown exactly where it changes something.
// Run from apps/web:  node <here>/style-snapshot.cjs <dist dir> <out.json> [world,world]
const { chromium } = require(require.resolve("playwright", { paths: [process.cwd(), require("child_process").execSync("npm root -g").toString().trim()] }));
const { spawn } = require("child_process");
const fs = require("fs");
const [dist, out, worldsArg] = process.argv.slice(2);
const WORLDS = (worldsArg ?? "midnight,glass").split(",");
const ROUTES = ["/", "/assignments", "/assignments/a-bio-06", "/courses", "/courses/bio-112/overview", "/courses/bio-112/work", "/courses/bio-112/calendar", "/courses/bio-112/grades", "/courses/bio-112/materials", "/courses/bio-112/notes", "/calendar", "/calendar?view=month", "/calendar?view=agenda", "/study", "/gradebook", "/review", "/resources", "/settings", "/settings/developer", "/integrations/canvas", "/ai"];
(async () => {
  const srv = spawn("node", ["node_modules/.bin/vite", "preview", "--outDir", dist, "--port", "4199", "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" });
  for (let i = 0; i < 80; i++) { try { if ((await fetch("http://127.0.0.1:4199/")).ok) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
  const browser = await chromium.launch();
  const result = {};
  for (const world of WORLDS) {
    const ctx = await browser.newContext({ viewport: { width: 1194, height: 834 }, reducedMotion: "reduce" });
    await ctx.addInitScript(w => { localStorage.setItem("northstar-theme", w); Date.now = (() => { const t = Date.parse("2026-12-17T17:00:00Z"); return () => t; })(); }, world);
    const page = await ctx.newPage();
    const capture = async key => {
      await page.waitForTimeout(400);
      await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => null))));
      result[world + " " + key] = await page.evaluate(() => {
        const rows = [];
        for (const el of document.querySelectorAll("body *")) {
          const cs = getComputedStyle(el);
          if (cs.display === "none") continue;
          const props = [];
          for (let i = 0; i < cs.length; i++) { const p = cs[i]; if (p.startsWith("--")) continue; props.push(p + ":" + cs.getPropertyValue(p)); }
          const r = el.getBoundingClientRect();
          rows.push(el.tagName.toLowerCase() + "." + (typeof el.className === "string" ? el.className.trim().split(/\s+/).join(".") : "") + " @" + [r.x, r.y, r.width, r.height].map(Math.round).join(",") + " " + props.join(";"));
        }
        return rows;
      });
    };
    for (const route of ROUTES) { await page.goto("http://127.0.0.1:4199" + route); await capture(route); }
    await page.goto("http://127.0.0.1:4199/"); await page.getByRole("button", { name: /Customize/ }).first().click(); await capture("customize");
    await page.goto("http://127.0.0.1:4199/"); await page.keyboard.press("Control+k"); await capture("palette");
    await page.goto("http://127.0.0.1:4199/"); await page.getByRole("button", { name: /Open notifications/ }).click(); await capture("notifications");
    await page.goto("http://127.0.0.1:4199/assignments"); await page.getByRole("button", { name: /New assignment/ }).click(); await capture("assignment-editor");
    await ctx.close();
  }
  fs.writeFileSync(out, JSON.stringify(result));
  await browser.close(); srv.kill();
  console.log("screens", Object.keys(result).length, "elements", Object.values(result).reduce((n, rows) => n + rows.length, 0));
})().catch(e => { console.error(String(e).slice(0, 400)); process.exit(1); });
