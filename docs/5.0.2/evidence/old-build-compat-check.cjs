// Run 2026-12-02 in the Claude Code cloud container: 5.0.1 = real build of 412f9552a1a15b9b38731da715b2c3f7728d2b94 served by vite preview on 127.0.0.1:4301;
// 5.0.2 = the authorized default build of this branch on 127.0.0.1:4302. Output follows the script in old-build-compat-result.txt.
// Old-build compatibility check (T-M4 / spec section 6, real builds): data upgraded by the authorized 5.0.2 build is
// opened by the real 5.0.1 build (qualified commit 412f955). Disposable Chromium profiles; no owner data.
const { chromium } = require("/home/user/NORTHSTAR-2.0/apps/web/node_modules/playwright");
const fs = require("fs");
const KEY = "northstar-5-academic-demo-v1", PRE = "northstar-5-academic-premigration-v1", REC = "northstar-5-academic-recovery-v1";
const log = (...a) => console.log(...a);
let failures = 0;
const check = (name, ok) => { log((ok ? "PASS " : "FAIL ") + name); if (!ok) failures += 1; };
(async () => {
  const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
  // 0. A genuine v1 workspace, seeded by the real 5.0.1 build.
  const seedPage = await (await browser.newContext()).newPage();
  await seedPage.goto("http://127.0.0.1:4301/");
  await seedPage.waitForTimeout(800);
  const seeded = await seedPage.evaluate(k => localStorage.getItem(k), KEY);
  check("5.0.1 seeds a schema-1 workspace", JSON.parse(seeded).schemaVersion === 1);
  // 1. The authorized 5.0.2 build opens that v1 text: nothing is written until a change is made.
  const a = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await a.goto("http://127.0.0.1:4302/");
  await a.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, v); }, [KEY, seeded]);
  await a.reload();
  await a.waitForFunction(() => document.documentElement.dataset.o2Gate);
  log("5.0.2 gate mode:", await a.evaluate(() => document.documentElement.dataset.o2Gate));
  await a.waitForTimeout(800);
  check("5.0.2 (authorized) opening the v1 workspace writes nothing", await a.evaluate(k => localStorage.getItem(k), KEY) === seeded && await a.evaluate(p => localStorage.getItem(p), PRE) === null);
  await a.goto("http://127.0.0.1:4302/assignments");
  const firstLocal = await a.evaluate(k => JSON.parse(localStorage.getItem(k)).assignments.find(x => (x.status ?? x.personalStatus) === "not_started").title, KEY);
  await a.getByLabel("Update personal status for " + firstLocal).selectOption("completed");
  await a.getByRole("status").filter({ hasText: "Your saved data now uses the new format" }).waitFor();
  const v2 = await a.evaluate(k => localStorage.getItem(k), KEY);
  const pre = await a.evaluate(k => localStorage.getItem(k), PRE);
  check("5.0.2 wrote schema v2 after the first change", JSON.parse(v2).schemaVersion === 2);
  check("5.0.2 kept the exact original (byte for byte) as a pre-upgrade copy before writing v2", JSON.parse(pre).length === 1 && JSON.parse(pre)[0].raw === seeded);
  await a.goto("http://127.0.0.1:4302/settings");
  const [dl] = await Promise.all([a.waitForEvent("download"), a.getByRole("button", { name: "Export for an older NORTHSTAR" }).click()]);
  const v1Backup = fs.readFileSync(await dl.path(), "utf8");
  // 2. Open that data with the real 5.0.1 build.
  const b = await (await browser.newContext()).newPage();
  await b.goto("http://127.0.0.1:4301/");
  await b.evaluate(([k, v, p, pv]) => { localStorage.setItem(k, v); localStorage.setItem(p, pv); }, [KEY, v2, PRE, pre]);
  await b.reload();
  await b.getByText("Your saved academic data could not be loaded").waitFor();
  check("5.0.1 shows the recovery banner for v2 data (does not load it as its own)", (await b.getByText("Your saved academic data could not be loaded").count()) === 1);
  for (const path of ["/assignments", "/calendar", "/settings", "/"]) await b.goto("http://127.0.0.1:4301" + path);
  await b.waitForTimeout(500);
  check("5.0.1 never overwrites the v2 text while browsing", await b.evaluate(k => localStorage.getItem(k), KEY) === v2);
  check("5.0.1 leaves the pre-upgrade copies untouched", await b.evaluate(p => localStorage.getItem(p), PRE) === pre);
  // 3. Rollback into the old build: import the explicit older-version backup produced by 5.0.2.
  await b.goto("http://127.0.0.1:4301/settings");
  b.once("dialog", d => d.accept());
  await b.locator('input[type="file"][accept*="json"]').first().setInputFiles({ name: "v1.json", mimeType: "application/json", buffer: Buffer.from(v1Backup) });
  await b.getByText("Backup restored in this browser.").waitFor();
  const after = JSON.parse(await b.evaluate(k => localStorage.getItem(k), KEY));
  const recovery = JSON.parse(await b.evaluate(r => localStorage.getItem(r) ?? "[]", REC));
  check("5.0.1 imports the older-version backup (stored text is v1 again)", after.schemaVersion === 1);
  check("5.0.1 kept the replaced v2 text in its recovery store before the import", recovery.some(e => e.raw === v2));
  check("the completed item reads In progress in 5.0.1 (the stated loss)", after.assignments.find(x => x.title === firstLocal).status === "in_progress");
  await browser.close();
  log(failures ? "RESULT: " + failures + " FAILED" : "RESULT: ALL OLD-BUILD CHECKS PASSED");
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
