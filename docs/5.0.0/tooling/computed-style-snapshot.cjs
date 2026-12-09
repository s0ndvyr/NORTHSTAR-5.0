const { chromium } = require("/opt/npm-tools/node_modules/playwright");
const fs = require("fs");
const ROUTES = ["/", "/assignments", "/courses", "/calendar", "/study", "/gradebook", "/review", "/resources", "/ai", "/settings", "/integrations/canvas", "/assignments/a-eng-01", "/courses/eng-204"];
const PROPS = ["color", "background-color", "background-image", "border-top-color", "border-right-color", "border-bottom-color", "border-left-color", "outline-color", "box-shadow", "text-shadow", "fill", "stroke", "caret-color"];
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1366, height: 1000 }, reducedMotion: "reduce" });
  const out = {};
  for (const theme of ["midnight", "light"]) {
    await page.goto("http://127.0.0.1:4173/"); await page.evaluate(t => { localStorage.clear(); localStorage.setItem("northstar-theme", t); }, theme);
    for (const r of ROUTES) {
      await page.goto("http://127.0.0.1:4173" + r); await page.waitForTimeout(300);
      out[theme + " " + r] = await page.evaluate(props => [...document.querySelectorAll("*")].map(e => { const cs = getComputedStyle(e); return props.map(p => cs.getPropertyValue(p)).join("|"); }), PROPS);
      // focus and hover states for interactive elements
    }
  }
  fs.writeFileSync(process.argv[2], JSON.stringify(out)); await b.close();
})();
