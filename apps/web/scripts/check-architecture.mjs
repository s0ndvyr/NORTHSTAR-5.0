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
  ["src/domain/provider-persistence.ts", /indexedDB/], // 5.0.1 provider store (inventory section 11)
  ["src/domain/dashboard-storage.ts", /localStorage/], // 5.0.4 Dashboard Studio store (inventory section 14)
  ["src/domain/workspace-kind.ts", /localStorage/], // 5.0.5 archived workspaces (inventory section 15)
  ["src/domain/diagnostic-storage.ts", /localStorage|indexedDB/], // 5.0.5.7 Developer Console: history in its own IndexedDB, settings in localStorage (inventory section 16)
  ["src/domain/appearance-store.ts", /localStorage/], // 5.0.6.1 personal appearance preferences and the northstar-theme key (inventory section 17)
  ["src/domain/academic-calendar-store.ts", /localStorage/], // 5.0.6.3 owner-entered marking periods (inventory section 18)
  ["src/domain/owned-store.ts", /localStorage/], // 5.0.7 NORTHSTAR-owned documents: school schedule and planner (inventory section 20)
  ["src/App.tsx", /localStorage/], // theme preference only (northstar-theme); since 5.0.6.1 unused (appearance-store.ts owns the theme)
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
for (const owner of ["src/domain/academic-repository.ts", "src/domain/assignment-artifact-storage.ts", "src/domain/artifact-audit.ts", "src/domain/provider-persistence.ts", "src/domain/dashboard-storage.ts", "src/domain/diagnostic-storage.ts", "src/domain/appearance-store.ts", "src/domain/academic-calendar-store.ts"]) {
  const text = code(join(APP, owner));
  const starts = [...text.matchAll(/(?:export\s+)?(?:async\s+)?function\s+(\w+)/g)].map(match => ({ index: match.index, name: match[1] }));
  for (const call of text.matchAll(/localStorage\.(?:getItem|setItem|removeItem)|indexedDB\.(?:open|deleteDatabase)|\.objectStore\((?:STORE_NAME|META_STORE|RECORD_STORE)\)\.(?:put|get|delete|openCursor)|objectStore\((?:STORE_NAME|META_STORE|RECORD_STORE)\)/g)) {
    const enclosing = starts.filter(start => start.index < call.index).pop();
    if (enclosing && !inventory.includes("`" + enclosing.name + "`")) fail("NS-DATA-006 storage call site missing from the inventory lifecycle table", join(APP, owner), enclosing.name);
  }
}

// NS-UX-001 / U-7: colour lives only in src/tokens.css and, since 5.0.6.8 (D-5068-02), in the Theme World files
// src/worlds/<id>.css. Other stylesheets and inline styles may not contain colour literals, and every --ns-* token they use
// must be defined in one of those files.
const tokens = read(join(APP, "src/tokens.css"));
const isWorldFile = path => /[\\/]src[\\/]worlds[\\/][a-z]+\.css$/.test(path);
const isColourSource = path => path.endsWith("tokens.css") || isWorldFile(path);
const worldFiles = walk(join(APP, "src")).filter(isWorldFile);
const defined = new Set([tokens, ...worldFiles.map(read)].flatMap(text => [...text.matchAll(/(--ns-[a-z0-9-]+)\s*:/g)].map(match => match[1])));
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d|\bhsla?\(\s*\d/;
for (const file of walk(join(APP, "src")).filter(path => path.endsWith(".css") && !isColourSource(path))) {
  const text = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
  const declarations = text.replace(/[^{}]+\{/g, "{");
  const literal = declarations.match(COLOUR_LITERAL);
  if (literal) fail("NS-UX-001 colour literal outside src/tokens.css and src/worlds/", file, literal[0]);
  for (const match of text.matchAll(/var\((--ns-[a-z0-9-]+)\)/g)) if (!defined.has(match[1])) fail("NS-UX-001 undefined design token", file, match[1]);
}
// NS-UX-001 (5.0.6.6): every custom property a stylesheet reads without a fallback is defined, in a stylesheet or by the
// application code (style properties set from TypeScript), so a renamed or misspelled alias (--ink, --line, --muted)
// can never silently resolve to nothing.
{
  const cssFiles = walk(join(APP, "src")).filter(path => path.endsWith(".css"));
  const known = new Set(cssFiles.flatMap(file => [...read(file).matchAll(/(--[a-z0-9-]+)\s*:/g)].map(match => match[1])));
  for (const file of productionFiles) for (const match of code(file).matchAll(/["'`](--[a-z0-9-]+)["'`]/g)) known.add(match[1]);
  for (const file of cssFiles) for (const match of read(file).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/var\((--[a-z0-9-]+)\)/g)) if (!known.has(match[1])) fail("NS-UX-001 undefined custom property", file, match[1]);
}
// NS-UX-001 (5.0.6.6): !important only in the global reduced-motion rule, which must beat every component transition.
// Anywhere else, raise specificity instead (CSS-AND-PERFORMANCE-5.0.6.6.md §1).
for (const file of walk(join(APP, "src")).filter(path => path.endsWith(".css"))) {
  const text = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  if (text.includes("!important")) fail("NS-UX-001 !important outside the reduced-motion rule", file, "!important");
}
// NS-UX-002 (Experience Transformation, docs/5.0.6/DESIGN-LANGUAGE.md; 5.0.6.8 D-5068-02): a Theme World is one file,
// src/worlds/<id>.css, holding its token block and its own shell. Shared stylesheets may not contain world-specific rules
// ([data-theme] selectors). In a world file every selector is scoped to that world, its keyframes are named ns-<id>-*,
// and it may change motion timing only under prefers-reduced-motion: no-preference (reduced motion always wins). Every
// world's token block defines exactly the colour roles that :root defines, so a world never falls back to Midnight colours.
for (const file of walk(join(APP, "src")).filter(path => path.endsWith(".css") && !isColourSource(path))) {
  const text = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
  if (/\[data-theme/.test(text)) fail("NS-UX-002 world-specific rule outside src/worlds/ (each world is its own file)", file, "[data-theme]");
}
/** Splits a selector list at its top-level commas only (a comma inside :where(...) or :is(...) does not split it). */
function topLevelSelectors(list) {
  const parts = []; let depth = 0, start = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === "(") depth++;
    else if (list[i] === ")") depth--;
    else if (list[i] === "," && depth === 0) { parts.push(list.slice(start, i)); start = i + 1; }
  }
  return [...parts, list.slice(start)];
}
const ROLE = /--ns-(?:surface|text|accent|border|line|shadow|focus|nav|overlay|state|chart)[a-z0-9-]*(?=\s*:)/g;
const rootBlock = tokens.match(/:root\{([\s\S]*?)\n\}/)?.[1] ?? "";
const rootRoles = new Set(rootBlock.match(ROLE) ?? []);
if (rootRoles.size < 20) fail("NS-UX-002 :root defines too few colour roles", "src/tokens.css", String(rootRoles.size));
if (/\[data-theme="[a-z]+"\]/.test(tokens.replace(/\/\*[\s\S]*?\*\//g, ""))) fail("NS-UX-002 a world block in src/tokens.css (worlds live in src/worlds/<id>.css)", "src/tokens.css", "[data-theme=");
// Every world in the registry (src/domain/worlds.ts) other than Midnight (the base, :root) has its file, is loaded by
// the world loader, and every light world gets the light course shades (WCAG 1.4.11 on light surfaces).
const worldsSource = read(join(APP, "src/domain/worlds.ts"));
const loaderSource = read(join(APP, "src/features/appearance/world-styles.ts"));
const registered = [...worldsSource.matchAll(/\{ id: "([a-z]+)", name: "[^"]+", tagline: "[^"]*", scheme: "(dark|light)"/g)].map(match => ({ id: match[1], scheme: match[2] }));
for (const file of worldFiles) if (!registered.some(world => file.endsWith("/" + world.id + ".css") && world.id !== "midnight")) fail("NS-UX-002 world file without a registered world", file, "src/domain/worlds.ts");
for (const { id, scheme } of registered) {
  if (id === "midnight") continue;
  const file = join(APP, "src/worlds", id + ".css");
  if (!worldFiles.includes(file)) { fail("NS-UX-002 world has no file", "src/worlds/" + id + ".css", id); continue; }
  if (!loaderSource.includes(`from "../../worlds/${id}.css?url"`)) fail("NS-UX-002 world not loaded by the world loader", "src/features/appearance/world-styles.ts", id);
  const text = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
  if (scheme === "light" && !/same-hue course shades/.test(read(file))) fail("NS-UX-002 light world without the light course shades", file, id);
  const keyframes = [...text.matchAll(/@keyframes\s+([A-Za-z0-9_-]+)/g)].map(match => match[1]);
  for (const name of keyframes) if (!name.startsWith("ns-" + id + "-")) fail("NS-UX-002 world keyframes must be named ns-" + id + "-*", file, name);
  const outsideKeyframes = text.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  for (const [, prelude] of outsideKeyframes.matchAll(/([^{}]+)\{/g)) {
    const head = prelude.trim();
    if (head.startsWith("@")) continue;
    for (const selector of topLevelSelectors(head)) if (!new RegExp(`^(?::root|html)?\\[data-theme="${id}"\\]`).test(selector.trim())) fail("NS-UX-002 selector not scoped to its world", file, selector.trim());
  }
  const motionFree = text.replace(/@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  const motion = motionFree.match(/--ns-(?:motion|press|ease)-[a-z-]*\s*:/);
  if (motion) fail("NS-UX-002 world changes motion outside prefers-reduced-motion: no-preference", file, motion[0]);
  const block = text.match(new RegExp(`\\[data-theme="${id}"\\]\\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
  const roles = new Set(block.match(ROLE) ?? []);
  const missing = [...rootRoles].filter(role => !roles.has(role));
  const extra = [...roles].filter(role => !rootRoles.has(role));
  if (missing.length || extra.length) fail("NS-UX-002 world " + id + " must define exactly the :root colour roles in its first block", file, [...missing.map(r => "missing " + r), ...extra.map(r => "unknown " + r)].join(", "));
}

for (const file of productionFiles.filter(path => path.endsWith(".tsx"))) {
  const literal = code(file).match(/style=\{\{[^}]*(#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d)/);
  if (literal) fail("NS-UX-001 colour literal in an inline style", file, literal[1]);
}

// NS-DATA-008 / CS-4 (5.0.2): workspaces read the assignment lifecycle through selectAssignmentLifecycle (and the helpers
// built on it), never the raw personalStatus / providerState fields. Only the model, its schema and persistence, the
// projection that builds the fields, the provider overlay store/editor and the shared state component may name them.
const LIFECYCLE_FIELD_OWNERS = new Set([
  "src/domain/academic.ts", "src/domain/academic-schema.ts", "src/domain/academic-repository.ts", "src/domain/academic-projection.ts",
  "src/domain/assignment-lifecycle.ts", "src/domain/provider-store.ts", "src/domain/field-authority-matrix.ts", "src/provider/ProviderViews.tsx",
  "src/AssignmentState.tsx",
]);
for (const file of productionFiles) {
  if (LIFECYCLE_FIELD_OWNERS.has(rel(file))) continue;
  const match = code(file).match(/\.(personalStatus|providerState)\b/);
  if (match) fail("NS-DATA-008 raw assignment state read outside the lifecycle selector", file, match[0]);
}

// O-2 (5.0.2): the upgrade gate's test override may never be reachable from application code.
for (const file of productionFiles) {
  if (rel(file) === "src/domain/data-upgrade-gate.ts") continue;
  if (/\bsetUpgradeGateForTests\b/.test(code(file))) fail("O-2 test-only upgrade gate override used by application code", file);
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

// NS-SEC-001 / CSP assessment assumptions: no injection sinks anywhere in app code, and no network client except the
// single same-origin BFF transport (5.0.1, NS-SEC-002). That module may only call relative BFF paths: it must not
// contain an absolute URL, and every fetch goes through its `call` helper, which prefixes BFF_BASE_PATH.
const NETWORK_OWNER = "src/domain/provider-transport.ts";
const INJECTION = /\b(dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|eval\(|new Function\()/;
const NETWORK = /\b(fetch\(|XMLHttpRequest|WebSocket|EventSource|navigator\.sendBeacon)/;
for (const file of productionFiles) {
  const text = code(file);
  const injection = text.match(INJECTION);
  if (injection) fail("NS-SEC-001 injection sink in app code", file, injection[0]);
  const network = text.match(NETWORK);
  if (network && rel(file) !== NETWORK_OWNER) fail("NS-SEC-001 network client outside the BFF transport", file, network[0]);
}
{
  const text = code(join(APP, NETWORK_OWNER));
  const absolute = text.match(/["'`]\s*(?:https?:|wss?:)?\/\/[^"'`]*/);
  if (absolute) fail("NS-SEC-002 the BFF transport may only call relative same-origin BFF paths", join(APP, NETWORK_OWNER), absolute[0]);
  const fetches = [...text.matchAll(/fetch\(/g)].length;
  const bffCalls = [...text.matchAll(/fetcher\(BFF_BASE_PATH \+ path/g)].length;
  if (bffCalls !== 1 || fetches > 1) fail("NS-SEC-002 the BFF transport must make every request through call() with BFF_BASE_PATH", join(APP, NETWORK_OWNER), fetches + " fetch, " + bffCalls + " BFF calls");
  if (/XMLHttpRequest|WebSocket|EventSource|sendBeacon/.test(text)) fail("NS-SEC-002 only fetch is allowed in the BFF transport", join(APP, NETWORK_OWNER));
}

// NS-CAN-005 / NS-SCOPE-001 / NS-CAI-009 (5.0.1): the server-side Canvas boundary is read-only. The allowlist declares
// paths only (no methods); the only non-GET upstream calls are the OAuth token exchange/refresh/revocation on
// /login/oauth2/token. No injection sink or dynamic code anywhere in server code.
const SERVER = join(APP, "server");
const serverFiles = walk(SERVER).filter(path => /\.ts$/.test(path) && !/\.test\.ts$/.test(path));
for (const file of serverFiles) {
  const text = code(file);
  const injection = text.match(INJECTION);
  if (injection) fail("NS-SEC-001 injection sink in server code", file, injection[0]);
  if (rel(file).startsWith("server/fixtures/")) continue; // the simulated upstream answers OAuth verbs itself
  for (const match of text.matchAll(/method:\s*"(POST|PUT|PATCH|DELETE)"/g)) {
    const line = text.slice(text.lastIndexOf("\n", match.index) + 1, text.indexOf("\n", match.index));
    const context = text.slice(Math.max(0, match.index - 400), match.index + 200);
    if (!/\/login\/oauth2\/token/.test(context)) fail("NS-CAN-005 non-GET upstream call outside the OAuth token endpoint", file, line.trim().slice(0, 100));
  }
}
{
  const allowlist = code(join(SERVER, "bff/canvas-allowlist.ts"));
  if (/\bmethod\b|"(POST|PUT|PATCH|DELETE)"/.test(allowlist)) fail("NS-CAN-005 the Canvas allowlist may contain read paths only", join(SERVER, "bff/canvas-allowlist.ts"));
  for (const match of allowlist.matchAll(/path:\s*"([^"]+)"/g)) if (!/^\/api\/v1\//.test(match[1])) fail("NS-CAN-005 allowlist path outside /api/v1", join(SERVER, "bff/canvas-allowlist.ts"), match[1]);
  if (/quiz|discussion|upload|conversation|\/submissions\/(?!.*students)/i.test(allowlist.replace(/submission_comments|students\/submissions|\/students\/submissions/g, ""))) fail("NS-SCOPE-001 excluded provider surface in the Canvas allowlist", join(SERVER, "bff/canvas-allowlist.ts"));
}

const checked = `${productionFiles.length} source files (${domainFiles.length} domain), ${serverFiles.length} server files, ${persistentNames.size} persistent names`;
if (failures.length) {
  console.error(`Architecture check FAILED (${failures.length}) over ${checked}:\n- ` + failures.join("\n- "));
  process.exit(1);
}
console.log(`Architecture check passed over ${checked}.`);
