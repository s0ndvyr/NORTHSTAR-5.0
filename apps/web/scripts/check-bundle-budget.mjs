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

const js = await measure(javascript);
// D-5068-02: the base stylesheet(s) load with the app; a world stylesheet loads only when that world is chosen. First
// load = base + the largest world (by raw size; its gzip is used with it).
const worldFiles = stylesheets.filter(file => WORLD_STYLESHEET.test(basename(file)));
const base = await measure(stylesheets.filter(file => !worldFiles.includes(file)));
const worlds = await Promise.all(worldFiles.map(async file => ({ name: basename(file), ...await measure([file]) })));
const largest = worlds.reduce((max, world) => (world.rawKiB > max.rawKiB ? world : max), { name: "none", rawKiB: 0, gzipKiB: 0 });
const { rows, failures } = evaluateBundleBudget({ javascriptRawKiB: js.rawKiB, javascriptGzipKiB: js.gzipKiB, cssRawKiB: base.rawKiB + largest.rawKiB, cssGzipKiB: base.gzipKiB + largest.gzipKiB, worldCssRawKiB: largest.rawKiB });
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
