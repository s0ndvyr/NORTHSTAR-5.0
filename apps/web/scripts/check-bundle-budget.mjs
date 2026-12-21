import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { basename } from "node:path";
import { WORLD_STYLESHEET, evaluateBundleBudget } from "./bundle-budget.mjs";

// Qualification step "Bundle budget". Budgets live in scripts/bundle-budget.mjs (authoritative).
const assetsDirectory = new URL(process.env.NORTHSTAR_BUNDLE_DIR ? "file://" + process.env.NORTHSTAR_BUNDLE_DIR.replace(/\/?$/, "/") : "../dist/assets/", import.meta.url);

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory.pathname, entry.name);
    if (entry.isDirectory()) files.push(...await collectFiles(new URL(entry.name + "/", directory)));
    else files.push(path);
  }
  return files;
}

const files = await collectFiles(assetsDirectory);
const javascript = files.filter(file => file.endsWith(".js"));
const stylesheets = files.filter(file => file.endsWith(".css"));

if (!javascript.length || !stylesheets.length) {
  console.error("Bundle budget check could not find both JavaScript and CSS assets in dist/assets.");
  process.exit(1);
}

async function measure(paths) {
  let raw = 0;
  let gzip = 0;
  for (const path of paths) {
    const bytes = await readFile(path);
    raw += bytes.byteLength;
    gzip += gzipSync(bytes).byteLength;
  }
  return { rawKiB: raw / 1024, gzipKiB: gzip / 1024 };
}

// D-507-02: first-load JavaScript is what index.html loads (module script and modulepreload); every other JavaScript
// file is an on-demand screen, which must be listed in index.html for the service worker (x-northstar-chunk). Without an
// index.html next to the assets (the checker's own tests) every JavaScript file counts as first load.
const indexHtml = await readFile(new URL("../index.html", assetsDirectory), "utf8").catch(() => null);
const referenced = rel => indexHtml ? new Set([...indexHtml.matchAll(new RegExp(`<(?:script|link)\\b[^>]*${rel}[^>]*\\b(?:src|href)="/assets/([^"]+\\.js)"`, "g"))].map(match => match[1])) : null;
const firstLoadNames = referenced('(?:type="module"|rel="modulepreload")');
const listedNames = referenced('rel="x-northstar-chunk"');
const firstLoadJs = firstLoadNames ? javascript.filter(file => firstLoadNames.has(basename(file))) : javascript;
const screens = await Promise.all(javascript.filter(file => !firstLoadJs.includes(file)).map(async file => ({ name: basename(file), listed: listedNames?.has(basename(file)) ?? false, ...await measure([file]) })));
const unlisted = screens.filter(screen => !screen.listed);
if (unlisted.length) { console.error("JavaScript files neither loaded first nor listed for offline use (x-northstar-chunk): " + unlisted.map(screen => screen.name).join(", ")); process.exit(1); }
const largestScreen = screens.reduce((max, screen) => (screen.rawKiB > max.rawKiB ? screen : max), { name: "none", rawKiB: 0 });
const js = await measure(firstLoadJs);
console.log("JavaScript first load: " + firstLoadJs.map(file => basename(file)).join(", ") + "; on-demand screens: " + screens.length + " (largest " + largestScreen.name + " " + largestScreen.rawKiB.toFixed(2) + " KiB)");
// D-5068-02: the base stylesheet(s) load with the app; a world stylesheet loads only when that world is chosen. First
// load = base + the largest world (by raw size; its gzip is used with it).
const worldFiles = stylesheets.filter(file => WORLD_STYLESHEET.test(basename(file)));
// D-507-02: a screen's own stylesheet (listed for offline use) loads with the screen, so it is not first-load CSS; it is
// measured with the screens below. Without index.html every non-world stylesheet counts as first load.
const listedCss = indexHtml ? new Set([...indexHtml.matchAll(/<link\b[^>]*rel="x-northstar-chunk"[^>]*\bhref="\/assets\/([^"]+\.css)"/g)].map(match => match[1])) : new Set();
const screenCssFiles = stylesheets.filter(file => !worldFiles.includes(file) && listedCss.has(basename(file)));
const firstLoadCssNames = indexHtml ? new Set([...indexHtml.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*\bhref="\/assets\/([^"]+\.css)"/g)].map(match => match[1])) : null;
const strayCss = firstLoadCssNames ? stylesheets.filter(file => !worldFiles.includes(file) && !screenCssFiles.includes(file) && !firstLoadCssNames.has(basename(file))) : [];
if (strayCss.length) { console.error("Stylesheets neither loaded first nor listed for offline use: " + strayCss.map(file => basename(file)).join(", ")); process.exit(1); }
const base = await measure(stylesheets.filter(file => !worldFiles.includes(file) && !screenCssFiles.includes(file)));
const screenCss = await Promise.all(screenCssFiles.map(async file => ({ name: basename(file), ...await measure([file]) })));
const largestScreenFile = [...screens, ...screenCss].reduce((max, file) => (file.rawKiB > max.rawKiB ? file : max), { name: "none", rawKiB: 0 });
const worlds = await Promise.all(worldFiles.map(async file => ({ name: basename(file), ...await measure([file]) })));
const largest = worlds.reduce((max, world) => (world.rawKiB > max.rawKiB ? world : max), { name: "none", rawKiB: 0, gzipKiB: 0 });
const { rows, failures } = evaluateBundleBudget({ javascriptRawKiB: js.rawKiB, javascriptGzipKiB: js.gzipKiB, cssRawKiB: base.rawKiB + largest.rawKiB, cssGzipKiB: base.gzipKiB + largest.gzipKiB, worldCssRawKiB: largest.rawKiB, screenJsRawKiB: largestScreenFile.rawKiB });
console.log("CSS first load = base " + base.rawKiB.toFixed(2) + " KiB + largest world (" + largest.name + ") " + largest.rawKiB.toFixed(2) + " KiB");
for (const world of worlds.sort((a, b) => a.name.localeCompare(b.name))) console.log("  world " + world.name + ": " + world.rawKiB.toFixed(2) + " KiB raw, " + world.gzipKiB.toFixed(2) + " KiB gzip");

for (const [label, actual, budget] of rows) {
  console.log(label + ": " + actual.toFixed(2) + " KiB / " + budget + " KiB budget");
}

if (failures.length) {
  console.error("Production bundle budget exceeded: " + failures.join(", "));
  process.exit(1);
}
console.log("Production bundle budgets passed.");
