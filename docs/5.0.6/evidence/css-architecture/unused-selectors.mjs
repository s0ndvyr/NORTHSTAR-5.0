// Finds selectors that can never match: every class a selector names must be producible by the application source
// (src/**/*.ts(x), index.html). A class counts as producible when it appears as a whole word in the source, or when a
// prefix of it ending in "-" appears right before a string end or a template hole (e.g. "tone-" + x, `tone-${x}`).
// Run from apps/web:  node <here>/unused-selectors.mjs [--write]
// --write removes dead selectors from their rules (and rules left with none). Prove with style-snapshot.cjs + compare.cjs.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const postcss = createRequire(process.cwd() + "/package.json")("postcss");
const write = process.argv.includes("--write");
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const sources = walk("src").filter(f => /\.(tsx?|mjs)$/.test(f) && !/\.test\./.test(f)).concat(["index.html"]);
const corpus = sources.map(f => fs.readFileSync(f, "utf8")).join("\n");
const words = new Set(corpus.match(/[A-Za-z_][\w-]*/g));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cache = new Map();
function producible(cls) {
  if (cache.has(cls)) return cache.get(cls);
  let ok = words.has(cls);
  for (let i = cls.indexOf("-"); !ok && i > 0; i = cls.indexOf("-", i + 1)) {
    const prefix = cls.slice(0, i + 1);
    ok = new RegExp("(?:^|[^\\w-])" + esc(prefix) + "(?:[\"'`]|\\$\\{)").test(corpus);
  }
  cache.set(cls, ok);
  return ok;
}
const classesOf = selector => [...selector.replace(/\[[^\]]*\]/g, "").replace(/:(?:not|is|where|has)\(/g, "(").matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map(m => m[1]);
let dead = 0, deadRules = 0, bytes = 0;
const order = ["tokens.css", "styles.css", "workspaces.css", "workspaces-503.css", "dashboard-504.css", "developer-console.css", "academic-563.css", "design.css"];
for (const name of order) {
  const file = path.join("src", name);
  const before = fs.readFileSync(file, "utf8");
  const root = postcss.parse(before);
  const report = [];
  root.walkRules(rule => {
    if (rule.parent?.type === "atrule" && /keyframes/.test(rule.parent.name)) return;
    const selectors = rule.selectors;
    // Inside :not(...) a missing class makes the selector broader, not dead: only count classes outside :not().
    const live = selectors.filter(sel => classesOf(sel.replace(/:not\([^)]*\)/g, "")).every(producible));
    if (live.length === selectors.length) return;
    dead += selectors.length - live.length;
    report.push(...selectors.filter(s => !live.includes(s)));
    if (live.length === 0) { deadRules++; rule.remove(); } else rule.selectors = live;
  });
  let changed = true;
  while (changed) { changed = false; root.walkAtRules(at => { if (at.nodes && at.nodes.length === 0) { at.remove(); changed = true; } }); }
  const after = root.toString();
  bytes += before.length - after.length;
  if (report.length) console.log(name + ": " + report.length + " dead selectors\n  " + report.join("\n  "));
  if (write && after !== before) fs.writeFileSync(file, after);
}
console.log(`dead selectors ${dead}, rules removed ${deadRules}, source bytes ${bytes}${write ? " (written)" : ""}`);
