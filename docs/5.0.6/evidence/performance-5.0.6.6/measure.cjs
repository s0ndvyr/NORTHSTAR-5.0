// Rendering measurements for docs/5.0.6/PERFORMANCE-5.0.6.6.md. Headless Chromium on a Linux container, 1194x834, with
// 4x CPU throttling to approximate a slower device. These are relative comparisons between two builds on the same
// machine, NOT iPad measurements (no GPU compositing, no ProMotion; nothing here says anything about 120 Hz).
// Run from apps/web:  node <here>/measure.cjs <before dist> <after dist> [runs]
// The two builds are served side by side and measured alternately in every iteration (A, B, A, B ...), so machine noise
// affects both equally; medians and interquartile ranges are reported.
const { chromium } = require(require.resolve("playwright", { paths: [process.cwd(), require("child_process").execSync("npm root -g").toString().trim()] }));
const { spawn } = require("child_process");
const [distA, distB, runsArg] = process.argv.slice(2);
const RUNS = Number(runsArg || 5);
const WORLDS = ["midnight", "nebula", "glass", "ember", "frost"];
const q = (values, f) => { const s = [...values].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * f))]; };
const round = v => Math.round(v * 10) / 10;
(async () => {
  const serve = (dist, port) => spawn("node", ["node_modules/.bin/vite", "preview", "--outDir", dist, "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" });
  const servers = [serve(distA, 4311), serve(distB, 4312)];
  const bases = ["http://127.0.0.1:4311", "http://127.0.0.1:4312"];
  for (const base of bases) for (let i = 0; i < 80; i++) { try { if ((await fetch(base + "/")).ok) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
  const browser = await chromium.launch();
  const measure = async (base, world) => {
    const ctx = await browser.newContext({ viewport: { width: 1194, height: 834 } });
    await ctx.addInitScript(w => localStorage.setItem("northstar-theme", w), world);
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Performance.enable");
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.goto(base + "/", { waitUntil: "load" });
    await page.locator(".dash-card").first().waitFor();
    await page.waitForTimeout(1200);
    const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(x => [x.name, x.value]));
    const fcp = await page.evaluate(() => performance.getEntriesByType("paint").find(e => e.name === "first-contentful-paint")?.startTime ?? null);
    const t0 = Date.now();
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: /^Assignments/ }).click();
    await page.locator(".assignment-row").first().waitFor();
    const route = Date.now() - t0;
    const switchMs = await page.evaluate(async () => {
      const times = [];
      for (const w of ["aurora", "glass", "light", "nebula", "midnight"]) {
        const s = performance.now(); document.documentElement.dataset.theme = w; document.querySelector(".app")?.setAttribute("data-theme", w); void document.body.offsetHeight;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); times.push(performance.now() - s);
      }
      times.sort((a, b) => a - b); return times[2];
    });
    await ctx.close();
    return { fcp, style: m.RecalcStyleDuration * 1000, layout: m.LayoutDuration * 1000, script: m.ScriptDuration * 1000, nodes: m.Nodes, route, switchMs };
  };
  const out = {};
  for (const world of WORLDS) {
    const rows = [[], []];
    for (let run = 0; run < RUNS; run++) for (const side of run % 2 ? [1, 0] : [0, 1]) rows[side].push(await measure(bases[side], world));
    out[world] = Object.fromEntries(Object.keys(rows[0][0]).map(k => [k, rows.map(r => { const v = r.map(x => x[k]); return { median: round(q(v, .5)), iqr: [round(q(v, .25)), round(q(v, .75))] }; })]));
  }
  await browser.close(); servers.forEach(s => s.kill());
  console.log(JSON.stringify({ before: distA, after: distB, runs: RUNS, cpuThrottle: 4, worlds: out }, null, 1));
})().catch(e => { console.error(String(e).slice(0, 400)); process.exit(1); });
