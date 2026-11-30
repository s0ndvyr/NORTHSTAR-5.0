import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { evaluateBundleBudget } from "./bundle-budget.mjs";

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
const css = await measure(stylesheets);
const { rows, failures } = evaluateBundleBudget({ javascriptRawKiB: js.rawKiB, javascriptGzipKiB: js.gzipKiB, cssRawKiB: css.rawKiB, cssGzipKiB: css.gzipKiB });

for (const [label, actual, budget] of rows) {
  console.log(label + ": " + actual.toFixed(2) + " KiB / " + budget + " KiB budget");
}

if (failures.length) {
  console.error("Production bundle budget exceeded: " + failures.join(", "));
  process.exit(1);
}
console.log("Production bundle budgets passed.");
