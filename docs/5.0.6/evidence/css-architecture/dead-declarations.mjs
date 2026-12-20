// Removes CSS declarations that can never apply: an earlier declaration of a property is dead when, for every selector of
// its rule, a later rule in the same at-rule context sets the same property on the same selector (same specificity:
// later wins). Kept on purpose: duplicates inside one rule (fallbacks such as vh then dvh), !important declarations, and
// overrides whose later value uses a newer feature (the earlier one may be a fallback). Run from apps/web:
//   node <here>/dead-declarations.mjs [--write]     prints bytes removed per file; --write rewrites src/*.css
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const postcss = createRequire(process.cwd() + "/package.json")("postcss");
const ORDER = ["tokens.css", "styles.css", "workspaces.css", "workspaces-503.css", "dashboard-504.css", "developer-console.css", "academic-563.css", "design.css"];
const MODERN = /dvh|svh|lvh|dvw|svw|lvw|color-mix|oklch|oklab|\blab\(|\blch\(|linear\(|env\(|@supports/;
const write = process.argv.includes("--write");
/** The later shorthands that reset an earlier longhand (CSS Cascade: a shorthand sets every longhand it covers). */
function resetters(prop) {
  const out = [prop];
  const side = /^(top|right|bottom|left)$/;
  let m;
  if ((m = /^border-(top|right|bottom|left)-(width|style|color)$/.exec(prop))) out.push("border", "border-" + m[1], "border-" + m[2]);
  else if ((m = /^border-(top|right|bottom|left)$/.exec(prop))) out.push("border");
  else if (/^border-(width|style|color)$/.test(prop)) out.push("border");
  else if (/^border-(top|bottom)-(left|right)-radius$/.test(prop)) out.push("border-radius");
  else if ((m = /^(padding|margin)-(top|right|bottom|left)$/.exec(prop))) out.push(m[1]);
  else if (side.test(prop)) out.push("inset");
  else if (/^background-(color|image|position|size|repeat|attachment|origin|clip)$/.test(prop)) out.push("background");
  else if (/^font-(family|size|weight|style|variant|stretch)$|^line-height$/.test(prop)) out.push("font");
  else if (/^transition-(property|duration|timing-function|delay)$/.test(prop)) out.push("transition");
  else if (/^animation-(name|duration|timing-function|delay|iteration-count|direction|fill-mode|play-state)$/.test(prop)) out.push("animation");
  else if (/^flex-(grow|shrink|basis)$/.test(prop)) out.push("flex");
  else if (/^(row|column)-gap$/.test(prop)) out.push("gap");
  else if (/^outline-(width|style|color)$/.test(prop)) out.push("outline");
  else if (/^overflow-(x|y)$/.test(prop)) out.push("overflow");
  else if (/^text-decoration-(line|style|color)$/.test(prop)) out.push("text-decoration");
  else if (/^grid-template-(columns|rows|areas)$/.test(prop)) out.push("grid-template");
  else if (/^list-style-(type|position|image)$/.test(prop)) out.push("list-style");
  return out;
}
const roots = ORDER.map(name => ({ name, root: postcss.parse(readFileSync("src/" + name, "utf8"), { from: name }) }));
const context = node => { const parts = []; for (let p = node.parent; p && p.type !== "root"; p = p.parent) if (p.type === "atrule") parts.unshift("@" + p.name + " " + p.params.replace(/\s+/g, " ").trim()); return parts.join(" | "); };
const norm = s => s.replace(/\s+/g, " ").trim();
// Pass 1: every declaration in cascade order.
const all = [];
for (const { root } of roots) root.walkDecls(decl => {
  const rule = decl.parent;
  if (rule.type !== "rule" || rule.parent?.type === "atrule" && /keyframes/.test(rule.parent.name)) return;
  all.push({ decl, rule, ctx: context(rule), selectors: rule.selectors.map(norm), prop: decl.prop.toLowerCase(), important: decl.important });
});
const last = new Map(); // ctx|selector|prop -> index of the last normal declaration of that exact property
all.forEach((entry, index) => { if (!entry.important) for (const s of entry.selectors) last.set(entry.ctx + "|" + s + "|" + entry.prop, index); });
// The latest later declaration that resets this one: the same property, or a shorthand covering it.
const latestReset = (entry, s) => Math.max(-1, ...resetters(entry.prop).map(p => last.get(entry.ctx + "|" + s + "|" + p) ?? -1));
let removed = 0;
const perFile = new Map();
all.forEach((entry, index) => {
  if (entry.important) return;
  const overriders = entry.selectors.map(s => latestReset(entry, s));
  if (overriders.some(i => i <= index)) return;
  if (overriders.some(i => all[i].rule === entry.rule)) return;          // same rule: a deliberate fallback
  if (overriders.some(i => MODERN.test(all[i].decl.value))) return;      // later value may need a fallback
  const file = entry.decl.source.input.from;
  perFile.set(file, (perFile.get(file) ?? 0) + entry.decl.toString().length + 1);
  removed++;
  entry.decl.remove();
});
for (const { root } of roots) { root.walkRules(rule => { if (rule.nodes.length === 0) rule.remove(); }); root.walkAtRules(at => { if (at.nodes && at.nodes.length === 0) at.remove(); }); }
console.log("dead declarations:", removed);
for (const [file, bytes] of perFile) console.log(" ", file, bytes, "bytes");
if (write) for (const { name, root } of roots) writeFileSync("src/" + name, root.toString());
