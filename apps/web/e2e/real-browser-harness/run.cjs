const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const SITE = path.join(__dirname, "site");
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  -> " + JSON.stringify(detail))); }

const state = { swFile: "sw-after.js", cacheName: null };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const send = (code, type, body, extra = {}) => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-cache", ...extra }); res.end(body); };
  if (url.pathname === "/__sw") { state.swFile = url.searchParams.get("file") || state.swFile; state.cacheName = url.searchParams.get("cache") || null; return send(200, "text/plain", "ok"); }
  if (url.pathname === "/sw.js") {
    let text = fs.readFileSync(state.swFile === "sw-after.js" ? path.join(__dirname, "../../public/sw.js") : path.join(__dirname, state.swFile), "utf8");
    if (state.cacheName) text = text.replace(/const CACHE_NAME = "[^"]+"/, 'const CACHE_NAME = "' + state.cacheName + '"');
    return send(200, "text/javascript", text, { "Service-Worker-Allowed": "/" });
  }
  if (/^\/a-\d+\.js$/.test(url.pathname)) return send(200, "text/javascript", "window.__assets=(window.__assets||0)+1;");
  if (url.pathname === "/" || url.pathname === "/index.html") return send(200, "text/html", '<!doctype html><title>NS shell</title><h1 id="shell">NORTHSTAR shell</h1><script>navigator.serviceWorker.register("/sw.js")</script>');
  if (url.pathname === "/domain.html") return send(200, "text/html", '<!doctype html><title>domain</title><script src="/domain.js"></script>');
  if (url.pathname === "/panel.html") return send(200, "text/html", '<!doctype html><title>panel</title><div id="root"></div><script src="/domain.js"></script><script src="/panel.js"></script>');
  const file = path.join(SITE, path.basename(url.pathname));
  if (fs.existsSync(file) && fs.statSync(file).isFile()) {
    const types = { ".js": "text/javascript", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
    return send(200, types[path.extname(file)] || "application/octet-stream", fs.readFileSync(file));
  }
  send(404, "text/html", "<title>404</title>not found");
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function fresh(browser, pageName) { const ctx = await browser.newContext({ acceptDownloads: true }); const page = await ctx.newPage(); await page.goto(base + pageName); return { ctx, page }; }
let base;

async function testWC09(browser) {
  const original = '{"schemaVersion":1,"revision":7,"courses":[ "é😀 – “quoted”"\n,{"id":';
  { // A1 byte-for-byte preservation, normal save refused, forced save archives first
    const { ctx, page } = await fresh(browser, "/domain.html");
    const out = await page.evaluate(orig => {
      localStorage.setItem(NS.ACADEMIC_STORAGE_KEY, orig);
      const loaded = NS.loadAcademicSnapshotResult();
      const temp = NS.createAssignment(loaded.snapshot, { courseId: loaded.snapshot.courses[0].id, title: "In temporary workspace", description: "", dueAt: "2026-12-10T17:00:00.000Z", pointsPossible: 5, priority: "normal", estimatedMinutes: 10, personalNotes: "" });
      const normalSave = NS.saveAcademicSnapshot(temp);
      const afterNormal = localStorage.getItem(NS.ACADEMIC_STORAGE_KEY);
      const forced = NS.saveAcademicSnapshot(NS.initialSnapshot(), true);
      const entries = NS.loadAcademicRecoveryEntries();
      return { status: loaded.status, reason: loaded.reason, normalSave, preserved: afterNormal === orig, forced, entries: entries.map(e => ({ raw: e.raw, reason: e.reason })), nowValid: NS.loadAcademicSnapshotResult().status };
    }, original);
    check("WC-09 real localStorage: damaged text reported unreadable", out.status === "unreadable" && out.reason === "malformed-json", out);
    check("WC-09 real localStorage: normal save refused and original byte-for-byte unchanged (unicode, U+2028, newline)", out.normalSave === false && out.preserved, out);
    check("WC-09 real localStorage: forced replace archives the exact original first", out.forced === true && out.entries.length === 1 && out.entries[0].raw === original && out.nowValid === "loaded", out);
    await ctx.close();
  }
  { // A2 real browser quota
    const { ctx, page } = await fresh(browser, "/domain.html");
    const out = await page.evaluate(orig => {
      localStorage.clear();
      localStorage.setItem(NS.ACADEMIC_STORAGE_KEY, orig);
      let n = 0, hitQuota = false;
      for (const size of [262144, 16384, 1024, 64, 4, 1]) { for (;;) { try { localStorage.setItem("filler-" + size + "-" + n++, "x".repeat(size)); } catch (e) { hitQuota = hitQuota || e.name === "QuotaExceededError"; break; } } }
      const forced = NS.saveAcademicSnapshot(NS.initialSnapshot(), true);
      const fresh1 = NS.startFreshAfterArchiving();
      const archived = localStorage.getItem(NS.ACADEMIC_RECOVERY_KEY);
      const same = localStorage.getItem(NS.ACADEMIC_STORAGE_KEY) === orig;
      Object.keys(localStorage).filter(k => k.startsWith("filler-")).forEach(k => localStorage.removeItem(k));
      const afterFree = NS.startFreshAfterArchiving();
      return { hitQuota, forced, fresh1: fresh1 === null, archivedKey: archived, same, afterFree: afterFree !== null, entries: NS.loadAcademicRecoveryEntries().map(e => e.raw) };
    }, original);
    check("WC-09 real quota: Chromium throws QuotaExceededError when storage is full", out.hitQuota, out);
    check("WC-09 real quota: failed archive blocks forced replace and start-fresh; original intact; no partial archive", out.forced === false && out.fresh1 && out.archivedKey === null && out.same, out);
    check("WC-09 real quota: after space is freed, start-fresh archives the exact original and succeeds", out.afterFree && out.entries.length === 1 && out.entries[0] === original, out);
    await ctx.close();
  }
}

async function testIndexedDb(browser) {
  const { ctx, page } = await fresh(browser, "/domain.html");
  const out = await page.evaluate(async () => {
    const bytes = new Uint8Array(5000).map((_, i) => (i * 7) % 251);
    const meta = await NS.saveAssignmentArtifactFile(new File([bytes], "notes.pdf", { type: "application/pdf" }));
    const listed = await NS.listAssignmentArtifactFiles();
    const read = await NS.readAssignmentArtifactFile(meta.id);
    const back = new Uint8Array(await read.blob.arrayBuffer());
    const sameBytes = back.length === bytes.length && back.every((b, i) => b === bytes[i]);
    await NS.deleteAssignmentArtifactFile(meta.id);
    const after = await NS.listAssignmentArtifactFiles();
    return { listedIds: listed.map(f => f.id), metaId: meta.id, name: listed[0]?.fileName, size: listed[0]?.sizeBytes, addedAtIsDate: !isNaN(Date.parse(listed[0]?.addedAt)), sameBytes, afterCount: after.length };
  });
  check("IndexedDB (real Chromium): save, list metadata, read bytes identical, delete", out.listedIds.length === 1 && out.listedIds[0] === out.metaId && out.name === "notes.pdf" && out.size === 5000 && out.addedAtIsDate && out.sameBytes && out.afterCount === 0, out);
  await ctx.close();
}

const SEED = async page => page.evaluate(async () => {
  // Valid saved workspace; X linked (old), Y orphan (old), Z recent orphan, P only named in a conflict store, W metadata without bytes.
  const put = (database, record) => new Promise((resolve, reject) => { const t = database.transaction("files", "readwrite"); t.objectStore("files").put(record); t.oncomplete = resolve; t.onerror = () => reject(t.error); });
  const first = await NS.saveAssignmentArtifactFile(new File(["z"], "recent.pdf", { type: "application/pdf" })); // creates the DB; this is "Z"
  const database = await new Promise((resolve, reject) => { const r = indexedDB.open("northstar-5-assignment-artifacts", 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  const old = new Date(Date.now() - 3 * 3600_000).toISOString();
  for (const [id, name] of [["artifact-X", "linked.pdf"], ["artifact-Y", "orphan.pdf"], ["artifact-P", "protected.pdf"]]) await put(database, { id, blob: new Blob([name]), fileName: name, mimeType: "application/pdf", sizeBytes: name.length, addedAt: old });
  database.close();
  let snapshot = NS.loadAcademicSnapshot();
  const assignmentId = snapshot.assignments[0].id;
  for (const [id, name] of [["artifact-X", "linked.pdf"], ["artifact-W", "gone.pdf"]]) snapshot = NS.addAssignmentArtifact(snapshot, { id, assignmentId, fileName: name, mimeType: "application/pdf", sizeBytes: 5, addedAt: old, source: "northstar" });
  const saved = NS.saveAcademicSnapshot(snapshot);
  localStorage.setItem(NS.ACADEMIC_CONFLICTS_KEY, JSON.stringify([{ id: "conflict-from-elsewhere", note: "refers to artifact-P" }]));
  return { saved, recentId: first.id, assignmentId };
});

async function testAudit(browser) {
  const { ctx, page } = await fresh(browser, "/domain.html");
  const seeded = await SEED(page);
  const audit = await page.evaluate(async () => { const r = await NS.auditStoredArtifacts(); return r.status === "ok" ? { status: r.status, orphans: r.audit.orphans.map(f => f.id), recent: r.audit.recent.map(f => f.id), prot: r.audit.protectedByRecovery.map(f => f.id), missing: r.audit.missingBytes.map(f => f.id), stored: r.audit.storedCount } : r; });
  check("Audit (real IndexedDB + localStorage): classifies orphan, recent, conflict-protected, linked and missing-bytes correctly", seeded.saved && JSON.stringify(audit.orphans) === '["artifact-Y"]' && JSON.stringify(audit.recent) === JSON.stringify([seeded.recentId]) && JSON.stringify(audit.prot) === '["artifact-P"]' && JSON.stringify(audit.missing) === '["artifact-W"]' && audit.stored === 4, audit);
  const blocked = await page.evaluate(async () => {
    const good = localStorage.getItem(NS.ACADEMIC_STORAGE_KEY);
    localStorage.setItem(NS.ACADEMIC_STORAGE_KEY, "{damaged");
    const unreadable = await NS.auditStoredArtifacts();
    localStorage.removeItem(NS.ACADEMIC_STORAGE_KEY);
    const none = await NS.auditStoredArtifacts();
    const stillDamagedNotOverwritten = true;
    localStorage.setItem(NS.ACADEMIC_STORAGE_KEY, good);
    return { unreadable, none, stillDamagedNotOverwritten };
  });
  check("Audit refuses to run on unreadable data (every file would otherwise look unlinked)", blocked.unreadable.status === "blocked" && blocked.unreadable.reason === "unreadable-data", blocked);
  check("Audit refuses to run when there is no saved workspace", blocked.none.status === "blocked" && blocked.none.reason === "no-saved-workspace", blocked);
  await ctx.close();
}

async function testPanel(browser) {
  const original = '{"schemaVersion":1,"revision":3,"assignments":[ "damaged';
  const { ctx, page } = await fresh(browser, "/domain.html");
  await page.evaluate(orig => { localStorage.setItem(NS.ACADEMIC_STORAGE_KEY, orig); NS.startFreshAfterArchiving(); }, original);
  await SEED(page);
  await page.goto(base + "/panel.html");
  await page.getByRole("heading", { name: "Archived copies of unreadable saved data" }).waitFor();
  const listItem = page.getByLabel("Archived copies").getByRole("listitem");
  check("Panel (real DOM): lists the archived recovery copy with its reason", (await listItem.count()) === 1 && /Damaged or cut-off text/.test(await listItem.innerText()), await listItem.allInnerTexts());
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download archived copy/ }).click()]);
  const downloaded = fs.readFileSync(await dl.path(), "utf8");
  check("Panel (real DOM): downloading an archived copy delivers the exact original text", downloaded === original && /^northstar-recovery-copy-.*\.json$/.test(dl.suggestedFilename()), { downloaded, name: dl.suggestedFilename() });
  page.once("dialog", d => d.dismiss());
  await page.getByRole("button", { name: /^Remove archived copy/ }).click();
  check("Panel (real DOM): declining the confirmation keeps the archived copy", (await page.evaluate(() => NS.loadAcademicRecoveryEntries().length)) === 1, null);

  await page.getByRole("button", { name: "Check attachment files" }).click();
  await page.getByLabel("Attachment check results").waitFor();
  const lines = await page.getByLabel("Attachment check results").innerText();
  check("Panel (real DOM): attachment check reports orphan, recent, protected and missing files", /4 stored files/.test(lines) && /1 not used by any assignment/.test(lines) && /added in the last 10 minutes/.test(lines) && /kept because a conflict copy or recovery copy refers to it/.test(lines) && /gone\.pdf/.test(lines), lines);

  // Race: another tab links the orphan after this check; the removal must re-check and spare it.
  await page.evaluate(() => { let s = NS.loadAcademicSnapshot(); s = NS.addAssignmentArtifact(s, { id: "artifact-Y", assignmentId: s.assignments[0].id, fileName: "orphan.pdf", mimeType: "application/pdf", sizeBytes: 10, addedAt: new Date().toISOString(), source: "northstar" }); window.__raceSaved = NS.saveAcademicSnapshot(s); });
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: /^Remove 1 unlinked file/ }).click();
  await page.getByText(/Removed 0 of 0 unlinked files/).waitFor();
  const afterRace = await page.evaluate(async () => ({ saved: window.__raceSaved, ids: (await NS.listAssignmentArtifactFiles()).map(f => f.id).sort() }));
  check("Panel (real DOM): a file linked after the check is re-verified and NOT deleted", afterRace.saved === true && afterRace.ids.includes("artifact-Y") && afterRace.ids.length === 4, afterRace);

  // Real removal: unlink Y again (remove its metadata), re-check, remove.
  await page.evaluate(() => { const s = NS.loadAcademicSnapshot(); const t = NS.deleteAssignmentArtifact(s, "artifact-Y"); window.__unlinked = NS.saveAcademicSnapshot(t); });
  await page.getByRole("button", { name: "Check attachment files" }).click();
  await page.getByRole("button", { name: /^Remove 1 unlinked file/ }).waitFor();
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: /^Remove 1 unlinked file/ }).click();
  await page.getByText(/Removed 1 of 1 unlinked file/).waitFor();
  const final = await page.evaluate(async () => (await NS.listAssignmentArtifactFiles()).map(f => f.id).sort());
  check("Panel (real DOM): confirmed cleanup deletes only the old unreferenced file; linked, recent and conflict-protected files survive", final.length === 3 && !final.includes("artifact-Y") && final.includes("artifact-X") && final.includes("artifact-P"), final);

  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: /^Remove archived copy/ }).click();
  await page.getByText("No archived copies.").waitFor();
  check("Panel (real DOM): confirmed removal deletes the archived copy and clears its storage key", (await page.evaluate(() => localStorage.getItem(NS.ACADEMIC_RECOVERY_KEY))) === null, null);

  // Blocked state in the UI
  await page.evaluate(() => localStorage.setItem(NS.ACADEMIC_STORAGE_KEY, "{damaged"));
  await page.getByRole("button", { name: "Check attachment files" }).click();
  await page.getByText(/could not be loaded, so attachment files cannot be checked safely/).waitFor();
  const stillThere = await page.evaluate(async () => ({ raw: localStorage.getItem(NS.ACADEMIC_STORAGE_KEY), files: (await NS.listAssignmentArtifactFiles()).length }));
  check("Panel (real DOM): with unreadable data the check is blocked with a message and nothing is deleted", stillThere.raw === "{damaged" && stillThere.files === 3, stillThere);
  await ctx.close();
}

async function testTwoTabs(browser) {
  const ctx = await browser.newContext();
  const p1 = await ctx.newPage(); const p2 = await ctx.newPage();
  await p1.goto(base + "/domain.html"); await p2.goto(base + "/domain.html");
  const input = t => ({ courseId: null, title: t, description: "", dueAt: "2026-12-10T17:00:00.000Z", pointsPossible: 5, priority: "normal", estimatedMinutes: 10, personalNotes: "" });
  await p1.evaluate(() => { window.__s = NS.loadAcademicSnapshot(); });
  await p2.evaluate(() => { window.__s = NS.loadAcademicSnapshot(); window.__events = []; addEventListener("storage", e => window.__events.push(e.key)); });
  const saved1 = await p1.evaluate(i => { const s = NS.createAssignment(window.__s, { ...i, courseId: window.__s.courses[0].id }); return NS.saveAcademicSnapshot(s); }, input("Tab ONE edit"));
  await p2.waitForFunction(() => window.__events.length > 0);
  const evKeys = await p2.evaluate(() => window.__events);
  const saved2 = await p2.evaluate(i => { const s = NS.createAssignment(window.__s, { ...i, courseId: window.__s.courses[0].id }); return NS.saveAcademicSnapshot(s); }, input("Tab TWO edit"));
  const view = await p1.evaluate(() => ({ stored: localStorage.getItem(NS.ACADEMIC_STORAGE_KEY), conflicts: NS.loadAcademicConflicts().map(c => ({ local: JSON.stringify(c.localSnapshot), saved: JSON.stringify(c.persistedSnapshot) })) }));
  check("Two real tabs: the first tab's save fires a storage event in the other tab", saved1 === true && evKeys.includes("northstar-5-academic-demo-v1"), { saved1, evKeys });
  check("Two real tabs: the competing second edit is preserved as a conflict and never overwrites the saved workspace", saved2 === true && view.stored.includes("Tab ONE edit") && !view.stored.includes("Tab TWO edit") && view.conflicts.length === 1 && view.conflicts[0].local.includes("Tab TWO edit") && view.conflicts[0].saved.includes("Tab ONE edit"), { saved2, conflicts: view.conflicts.length });
  await ctx.close();
}

async function setSw(file, cache) { await fetch(base + "/__sw?file=" + file + (cache ? "&cache=" + cache : "")); }
async function controlled(page) { await page.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller); }

async function testServiceWorker(browser, swFile, label, expectBounded) {
  await setSw(swFile, null);
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(base + "/"); await controlled(page);
  const keys0 = await page.evaluate(async () => { const out = {}; for (const k of await caches.keys()) out[k] = (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname); return out; });
  check(label + " install: shell precached under northstar-shell-v5.0.0", JSON.stringify(Object.keys(keys0)) === '["northstar-shell-v5.0.0"]' && ["/", "/index.html", "/manifest.webmanifest", "/northstar-icon.svg"].every(p => keys0["northstar-shell-v5.0.0"].includes(p)), keys0);

  await ctx.setOffline(true);
  await page.reload();
  check(label + " offline reload serves the cached shell", (await page.title()) === "NS shell" && (await page.locator("#shell").count()) === 1, await page.title());
  await page.goto(base + "/deep/route/anywhere").catch(() => {});
  check(label + " offline navigation to an uncached route falls back to the shell", (await page.title()) === "NS shell", await page.title());
  await ctx.setOffline(false);

  // update: a new worker with a new cache name replaces the old cache
  await setSw(swFile, "northstar-shell-v5.0.1");
  await page.goto(base + "/");
  await page.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(); await reg.update(); });
  for (let i = 0; i < 60; i++) { const k = await page.evaluate(async () => (await caches.keys()).join()); if (k === "northstar-shell-v5.0.1") break; await sleep(250); }
  const keys1 = await page.evaluate(async () => (await caches.keys()));
  check(label + " update: new worker activates and the old cache is deleted", JSON.stringify(keys1) === '["northstar-shell-v5.0.1"]', keys1);
  await ctx.setOffline(true); await page.reload();
  check(label + " update: offline reload still works after the update", (await page.title()) === "NS shell", await page.title());
  await ctx.setOffline(false);

  // cache bound
  await setSw(swFile, "northstar-shell-v5.0.1");
  const count = await page.evaluate(async () => {
    for (let i = 0; i < 90; i++) await new Promise((resolve, reject) => { const s = document.createElement("script"); s.src = "/a-" + i + ".js"; s.onload = resolve; s.onerror = reject; document.head.appendChild(s); });
    await new Promise(r => setTimeout(r, 800));
    const cache = await caches.open((await caches.keys())[0]);
    const urls = (await cache.keys()).map(r => new URL(r.url).pathname);
    return { assets: urls.filter(p => /^\/a-\d+\.js$/.test(p)).length, shell: urls.filter(p => !/^\/a-\d+\.js$/.test(p)).sort() };
  });
  if (expectBounded) check(label + " cache bound: 90 distinct assets leave at most 60 cached and the shell intact", count.assets <= 60 && count.assets > 0 && count.shell.includes("/index.html") && count.shell.includes("/manifest.webmanifest"), count);
  else check(label + " cache bound (negative control): unbounded growth reproduced, 90 assets all cached", count.assets === 90, count);
  await ctx.close();
}

(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch();
  console.log("Chromium " + browser.version() + " against " + base);
  try {
    await testWC09(browser); await testIndexedDb(browser); await testAudit(browser); await testPanel(browser); await testTwoTabs(browser);
    await testServiceWorker(browser, "sw-before.js", "SW BEFORE fix", false);
    await testServiceWorker(browser, "sw-after.js", "SW AFTER fix", true);
  } catch (e) { check("harness error", false, String(e && e.stack || e)); }
  await browser.close(); server.close();
  const failed = results.filter(r => !r.ok).length;
  console.log("\nREAL-BROWSER HARNESS: " + (results.length - failed) + " passed, " + failed + " failed, " + results.length + " total");
  process.exit(failed ? 1 : 0);
})();
