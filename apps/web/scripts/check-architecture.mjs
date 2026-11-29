// Architecture, persistence-boundary and scope guard for apps/web (NS-ARCH-002, NS-MIG-004, NS-DATA-006, NS-SCOPE-001,
// NS-SEC-001). Plain Node, no dependencies, so it runs identically locally and in CI: `npm run check:architecture`.
// Every rule names the requirement it protects. A failure prints the file and the rule and exits 1.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("..", import.meta.url));
const REPO = join(APP, "..", "..");
const INVENTORY = join(REPO, "docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md");

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const sourceFiles = walk(join(APP, "src")).filter(path => /\.(ts|tsx)$/.test(path));
const productionFiles = sourceFiles.filter(path => !/\.test\.tsx?$/.test(path));
const domainFiles = productionFiles.filter(path => path.includes(`${join("src", "domain")}`));
const rel = path => relative(APP, path).split("\\").join("/");
const read = path => readFileSync(path, "utf8");
// Comments are stripped so documentation that names a forbidden API does not trip a rule.
const code = path => read(path).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const failures = [];
const fail = (rule, file, detail) => failures.push(`${rule}: ${rel(file)}${detail ? " — " + detail : ""}`);

// NS-ARCH-002: the domain layer is framework-free and never imports UI modules.
const UI_PACKAGES = /from\s+["'](react|react-dom|react-dom\/client|react-router-dom|framer-motion|lucide-react)["']/;
for (const file of domainFiles) {
  const text = code(file);
  if (UI_PACKAGES.test(text)) fail("NS-ARCH-002 domain imports a UI framework", file, text.match(UI_PACKAGES)[1]);
  for (const match of text.matchAll(/from\s+["'](\.\.\/[^"']*)["']/g)) fail("NS-ARCH-002 domain imports outside src/domain", file, match[1]);
  if (/\.tsx$/.test(file)) fail("NS-ARCH-002 domain contains JSX", file);
}

// NS-MIG-004 / NS-DATA-006: only these modules may touch browser persistence. Anything else must go through them.
const PERSISTENCE_OWNERS = new Map([
  ["src/domain/academic-repository.ts", /localStorage/],
  ["src/domain/assignment-artifact-storage.ts", /indexedDB/],
  ["src/domain/artifact-audit.ts", /localStorage/], // read-only: conflict and recovery text for protection checks
  ["src/App.tsx", /localStorage/], // theme preference only (northstar-theme)
]);
const PERSISTENCE_API = /\b(localStorage|sessionStorage|indexedDB|caches\.(open|keys|match|delete)|document\.cookie)\b/;
for (const file of productionFiles) {
  const text = code(file);
  const match = text.match(PERSISTENCE_API);
  if (!match) continue;
  const allowed = PERSISTENCE_OWNERS.get(rel(file));
  if (!allowed || !allowed.test(match[0])) fail("NS-MIG-004 unapproved persistence access", file, match[0]);
}
for (const line of code(join(APP, "src/App.tsx")).split("\n")) {
  if (/localStorage/.test(line) && !/"northstar-theme"/.test(line)) fail("NS-MIG-004 App.tsx may only store the theme preference", join(APP, "src/App.tsx"), line.trim().slice(0, 100));
}

// NS-MIG-004: every persistent key, database and cache name used by the app is listed in the persistence inventory.
const inventory = read(INVENTORY);
const persistentNames = new Set();
for (const file of [...productionFiles, join(APP, "public/sw.js")]) {
  for (const match of code(file).matchAll(/["'`](northstar-(?:5-[a-z-]+(?:-v\d+)?|theme|shell-(?:v[\d.]+)?))["'`]/g)) persistentNames.add(match[1]);
}
for (const name of persistentNames) if (!inventory.includes("`" + name + "`")) fail("NS-MIG-004 persistent name missing from SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md", INVENTORY, name);

// NS-DATA-006: every function in a persistence-owner domain module that touches storage is listed in the inventory's
// call-site lifecycle table, so the documented lifecycle cannot silently drift from the code.
for (const owner of ["src/domain/academic-repository.ts", "src/domain/assignment-artifact-storage.ts", "src/domain/artifact-audit.ts"]) {
  const text = code(join(APP, owner));
  const starts = [...text.matchAll(/(?:export\s+)?(?:async\s+)?function\s+(\w+)/g)].map(match => ({ index: match.index, name: match[1] }));
  for (const call of text.matchAll(/localStorage\.(?:getItem|setItem|removeItem)|indexedDB\.open|\.objectStore\(STORE_NAME\)\.(?:put|get|delete|openCursor)|objectStore\(STORE_NAME\)/g)) {
    const enclosing = starts.filter(start => start.index < call.index).pop();
    if (enclosing && !inventory.includes("`" + enclosing.name + "`")) fail("NS-DATA-006 storage call site missing from the inventory lifecycle table", join(APP, owner), enclosing.name);
  }
}

// NS-UX-001 / U-7: src/tokens.css is the single authoritative colour source. Other stylesheets and inline styles may not
// contain colour literals, and every --ns-* token they use must be defined there.
const tokens = read(join(APP, "src/tokens.css"));
const defined = new Set([...tokens.matchAll(/(--ns-[a-z0-9-]+)\s*:/g)].map(match => match[1]));
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d|\bhsla?\(\s*\d/;
for (const file of walk(join(APP, "src")).filter(path => path.endsWith(".css") && !path.endsWith("tokens.css"))) {
  const text = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
  const declarations = text.replace(/[^{}]+\{/g, "{");
  const literal = declarations.match(COLOUR_LITERAL);
  if (literal) fail("NS-UX-001 colour literal outside src/tokens.css", file, literal[0]);
  for (const match of text.matchAll(/var\((--ns-[a-z0-9-]+)\)/g)) if (!defined.has(match[1])) fail("NS-UX-001 undefined design token", file, match[1]);
}
for (const file of productionFiles.filter(path => path.endsWith(".tsx"))) {
  const literal = code(file).match(/style=\{\{[^}]*(#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d)/);
  if (literal) fail("NS-UX-001 colour literal in an inline style", file, literal[1]);
}

// NS-SCOPE-001: no native submission, quiz/test engine or general document editor in the new app.
const SCOPE = [
  [/\bsubmitAssignment\b|\bturnIn[A-Z]\w*|\/submissions\b/, "native assignment submission"],
  [/\bcontentEditable\b|\bcontenteditable\b|execCommand\(/, "general-purpose document editor"],
  [/\b(startQuiz|quizTimer|timeLimitSeconds|submitAttempt)\b/, "timed quiz/test engine"],
];
for (const file of productionFiles) {
  const text = code(file);
  for (const [pattern, label] of SCOPE) if (pattern.test(text)) fail("NS-SCOPE-001 excluded capability: " + label, file, text.match(pattern)[0]);
}

// NS-SEC-001 / CSP assessment assumptions and "no provider connected": no network clients or injection sinks in app code.
const UNSAFE = /\b(fetch\(|XMLHttpRequest|WebSocket|EventSource|navigator\.sendBeacon|dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|eval\(|new Function\()/;
for (const file of productionFiles) {
  const match = code(file).match(UNSAFE);
  if (match) fail("NS-SEC-001 network client or injection sink in app code", file, match[0]);
}

const checked = `${productionFiles.length} source files (${domainFiles.length} domain), ${persistentNames.size} persistent names`;
if (failures.length) {
  console.error(`Architecture check FAILED (${failures.length}) over ${checked}:\n- ` + failures.join("\n- "));
  process.exit(1);
}
console.log(`Architecture check passed over ${checked}.`);
