"""
5.0.6.2 colour migration: palette references in component stylesheets -> semantic role tokens that switch with the
theme, so the Light theme's one-off overrides can be removed.

Per declaration (selector group S, property P, value V):
  * every selector in S has a Light override for P whose value has the same template (only tokens differ)
      -> token pairs (dark, light)
  * no selector in S has a Light override for P  -> theme-invariant pairs (t, t)
  * anything else (mixed, different template, alpha change) -> left untouched (the override stays)
Pairs are clustered per category (property class x hue family) with a CIEDE76 tolerance on BOTH themes; a cluster's
role takes the most used pair (existing palette values only, no new colours). Consumed Light declarations are removed.
"""
import os, re, json, math, sys, collections

ROOT = os.path.join(os.getcwd(), "src") + os.sep  # run from apps/web
FILES = ["styles.css", "workspaces.css", "workspaces-503.css", "dashboard-504.css"]
T = float(sys.argv[1]) if len(sys.argv) > 1 else 6.0
DRY = "--dry" in sys.argv

tokens_css = open(ROOT + "tokens.css").read()
PAL = {m.group(1): tuple(map(int, m.group(2).split())) for m in re.finditer(r"(--ns-[a-z]+-[0-9]+[a-z]?): (\d+ \d+ \d+);", tokens_css)}

def lab(rgb):
    def f(c):
        c /= 255; return ((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92
    r, g, b = map(f, rgb)
    x = (0.4124*r + 0.3576*g + 0.1805*b) / 0.95047; y = 0.2126*r + 0.7152*g + 0.0722*b; z = (0.0193*r + 0.1192*g + 0.9505*b) / 1.08883
    g2 = lambda t: t ** (1/3) if t > 0.008856 else 7.787*t + 16/116
    fx, fy, fz = g2(x), g2(y), g2(z); return (116*fy - 16, 500*(fx - fy), 200*(fy - fz))
de = lambda a, b: math.dist(lab(PAL[a]), lab(PAL[b]))

def family(tok):
    L, a, b = lab(PAL[tok]); C = math.hypot(a, b); h = math.degrees(math.atan2(b, a)) % 360
    if C < 12: return "neutral"
    if h < 45 or h >= 330: return "danger"
    if h < 100: return "warning"
    if h < 165: return "success"
    return "accent"

def pclass(prop):
    if prop in ("color", "-webkit-text-fill-color", "caret-color", "fill", "stroke", "text-decoration-color"): return "text"
    if prop.startswith("background"): return "surface"
    if prop.startswith("border") or prop.startswith("outline"): return "border"
    if prop == "box-shadow": return "effect"
    return None

KEEP = re.compile(r"quiet-action|theme-choice|icon-action|danger-action|\bselect\b|\boption\b|\.active\b|button")
TOKEN = re.compile(r"var\((--ns-(?!role-|course-)[a-z]+-[0-9]+[a-z]?)\)")

# ---- tiny CSS parser (rules inside at-rule blocks keep their context) -------------------------------------------------
def parse(text):
    items = []; i = 0; n = len(text)
    def block(start, ctx):
        out = []; i = start
        while i < n:
            if text[i] in " \n\t": i += 1; continue
            if text.startswith("/*", i): j = text.index("*/", i) + 2; i = j; continue
            if text[i] == "}": return out, i + 1
            j = text.index("{", i); head = text[i:j].strip()
            if head.startswith("@media") or head.startswith("@supports"):
                inner, k = block(j + 1, ctx + [head]); out.append(("at", head, inner, i, k)); i = k; continue
            if head.startswith("@keyframes") or head.startswith("@font-face"):
                depth = 0; k = j
                while True:
                    if text[k] == "{": depth += 1
                    elif text[k] == "}":
                        depth -= 1
                        if depth == 0: break
                    k += 1
                i = k + 1; continue
            k = text.index("}", j); out.append(("rule", head, text[j+1:k], ctx, j + 1, k)); i = k + 1
        return out, i
    items, _ = block(0, [])
    return items

def split_sel(sel): return [p.strip() for p in re.split(r",(?![^(]*\))", sel) if p.strip()]
def expand_light(sel):
    out = []
    for part in split_sel(sel):
        m = re.match(r'\.app\[data-theme="light"\]\s*:is\((.*)\)\s*$', part)
        if m: out += [("light", p.strip()) for p in split_sel(m.group(1))]
        elif 'data-theme="light"' in part:
            core = re.sub(r'^\.app\[data-theme="light"\]\s*', "", part)
            out.append(("light", core) if not part.startswith(":root") and core != part else ("root", part))
        else: out.append(("base", part))
    return out
def decls(body):
    res = []
    for d in body.split(";"):
        if ":" in d and not d.strip().startswith("--"):
            k, v = d.split(":", 1); res.append((k.strip(), v.strip()))
        elif d.strip().startswith("--") and ":" in d:
            k, v = d.split(":", 1); res.append((k.strip(), v.strip()))
    return res
def flat(items):
    for it in items:
        if it[0] == "at": yield from flat(it[2])
        else: yield it

sources = {f: open(ROOT + f).read() for f in FILES}
parsed = {f: parse(sources[f]) for f in FILES}

# Light overrides: (context, core selector, prop) -> list of (file, rule, value)
light = collections.defaultdict(list)
light_rules = []
for f in FILES:
    for r in flat(parsed[f]):
        _, sel, body, ctx, s0, s1 = r
        ex = expand_light(sel)
        if any(kind == "light" for kind, _ in ex):
            cores = [c for kind, c in ex if kind == "light"]
            light_rules.append((f, r, cores))
            for k, v in decls(body):
                for c in cores: light[(tuple(ctx), c, k)].append(v)

template = lambda v: TOKEN.sub("T", v)

# ---- collect pairs per base declaration --------------------------------------------------------------------------------
plans = []   # (file, rule, prop, value, pairs) ; pairs: list of (dark, light)
consumed = set()  # (ctx, core, prop)
skipped = collections.Counter()
for f in FILES:
    for r in flat(parsed[f]):
        _, sel, body, ctx, s0, s1 = r
        if any(kind != "base" for kind, _ in expand_light(sel)): continue
        cores = split_sel(sel)
        for k, v in decls(body):
            toks = TOKEN.findall(v)
            if not toks or pclass(k) is None: continue
            ovs = [light.get((tuple(ctx), c, k)) for c in cores]
            if all(o is None for o in ovs):
                plans.append((f, r, k, v, [(t, t) for t in toks])); continue
            if any(o is None for o in ovs): skipped["mixed"] += 1; continue
            vals = {o[-1] for o in ovs}
            if len(vals) != 1: skipped["different overrides"] += 1; continue
            lv = vals.pop()
            if template(lv) != template(v): skipped["template differs"] += 1; continue
            ltoks = TOKEN.findall(lv)
            # Shared controls whose Light look also comes from other rules (found by the computed-colour diff): keep.
            if any(KEEP.search(c) for c in cores): skipped["kept (shared control)"] += 1; continue
            plans.append((f, r, k, v, list(zip(toks, ltoks))))
            for c in cores: consumed.add((tuple(ctx), c, k))

# ---- cluster ----------------------------------------------------------------------------------------------------------
EXISTING = {}
rm = re.search(r":root\{(.*?)\}", tokens_css[tokens_css.index("Layer 2: semantic roles, Midnight"):], re.S).group(1)
lm = re.search(r'\.app\[data-theme="light"\]\{(.*?)\}', tokens_css, re.S).group(1)
dark_roles = dict(re.findall(r"(--ns-role-[a-z0-9-]+): var\((--ns-[a-z0-9-]+)\)", rm))
light_roles = dict(re.findall(r"(--ns-role-[a-z0-9-]+): var\((--ns-[a-z0-9-]+)\)", lm))
for role, d in dark_roles.items():
    if d in PAL and light_roles.get(role, d) in PAL: EXISTING[role] = (d, light_roles.get(role, d))

usage = collections.Counter()
cat_of = {}
for f, r, k, v, pairs in plans:
    for p in pairs:
        cat = pclass(k) + ("" if family(p[0]) == "neutral" else "-" + family(p[0]))
        usage[(cat, p)] += 1; cat_of[p] = cat

def dist(p, q): return max(de(p[0], q[0]), de(p[1], q[1]))
roles = {}  # (cat, center pair) -> name
centers = collections.defaultdict(list)
# seed with existing roles of a matching category
for role, pair in EXISTING.items():
    cls = "text" if "text" in role or "state" in role or "nav-active" in role else "surface" if "surface" in role else "border" if "border" in role or "focus" in role else None
    if not cls: continue
    fam = family(pair[0]); cat = cls + ("" if fam == "neutral" else "-" + fam)
    centers[cat].append(pair); roles[(cat, pair)] = role
# Text colours were tuned for WCAG contrast: a text role must reproduce the original colour exactly in both themes.
tol = lambda cat: 0.0 if cat.startswith("text") else T
for (cat, p), n in sorted(usage.items(), key=lambda x: -x[1]):
    if not any(dist(p, c) <= tol(cat) for c in centers[cat]): centers[cat].append(p)
assign = {}; worst = 0
for (cat, p), n in usage.items():
    c = min(centers[cat], key=lambda c: dist(p, c)); assert dist(p, c) <= tol(cat), (cat, p, c); assign[(cat, p)] = c; worst = max(worst, dist(p, c))
# names: category + ordinal by dark lightness
NAME = {"text": "text", "surface": "surface", "border": "line", "effect": "shadow"}
for cat, cs in centers.items():
    base, _, fam = cat.partition("-")
    prefix = NAME[base] + ("-" + fam if fam else "")
    free = [c for c in cs if (cat, c) not in roles]
    order = sorted(free, key=lambda c: -lab(PAL[c[0]])[0] if base == "text" else lab(PAL[c[0]])[0])
    for i, c in enumerate(order, 1): roles[(cat, c)] = "--ns-role-" + prefix + "-" + str(i)

used_roles = {roles[(cat, assign[(cat, p)])] for (cat, p) in usage}
print("plans", len(plans), "skipped", dict(skipped), "pairs", len(usage), "roles used", len(used_roles), "new", len([r for r in used_roles if r not in EXISTING]), "worst dE", round(worst, 1))
if DRY: sys.exit(0)

# ---- rewrite -------------------------------------------------------------------------------------------------------------
edits = collections.defaultdict(list)  # file -> [(start, end, newbody)]
for f in FILES:
    for r in flat(parsed[f]):
        _, sel, body, ctx, s0, s1 = r
        ex = expand_light(sel)
        if any(kind == "light" for kind, _ in ex):
            cores = [c for kind, c in ex if kind == "light"]
            keep = []
            for d in body.split(";"):
                if ":" not in d: continue
                k = d.split(":", 1)[0].strip()
                if all((tuple(ctx), c, k) in consumed for c in cores): continue
                keep.append(d.strip())
            edits[f].append((s0, s1, ";".join(keep), True))
            continue
        if any(kind != "base" for kind, _ in ex): continue
        new = []
        changed = False
        for d in body.split(";"):
            if ":" not in d: new.append(d); continue
            k, v = d.split(":", 1); kk = k.strip()
            plan = next((p for p in plans if p[1] is r and p[2] == kk and p[3] == v.strip()), None)
            if plan:
                pairs = iter(plan[4])
                def sub(m):
                    p = next(pairs); cat = pclass(kk) + ("" if family(p[0]) == "neutral" else "-" + family(p[0])); return "var(" + roles[(cat, assign[(cat, p)])] + ")"
                v = TOKEN.sub(sub, v); changed = True
            new.append(k + ":" + v)
        if changed: edits[f].append((s0, s1, ";".join(new), False))
for f, es in edits.items():
    text = sources[f]
    for s0, s1, body, is_light in sorted(es, key=lambda e: -e[0]):
        text = text[:s0] + body + text[s1:]
    # drop Light rules that became empty
    text = re.sub(r'[^{}]*data-theme="light"[^{}]*\{\s*\}', "", text)
    open(ROOT + f, "w").write(text)

# role definitions
dark_defs = []; light_defs = []
for (cat, c), name in sorted(roles.items(), key=lambda x: x[1]):
    if name in EXISTING or name not in used_roles: continue
    dark_defs.append("  %s: var(%s);" % (name, c[0])); light_defs.append("  %s: var(%s);" % (name, c[1]))
tokens = tokens_css
anchor = "  --ns-role-surface-app: var(--ns-slate-04); /* App background */"
tokens = tokens.replace(anchor, "  /* 5.0.6.2 migrated roles (DESIGN-SYSTEM-5.0.6.2.md): text, surface, line and shadow tiers by family. */\n" + "\n".join(dark_defs) + "\n" + anchor, 1)
lanchor = '.app[data-theme="light"]{\n'
tokens = tokens.replace(lanchor, lanchor + "\n".join(d for d, ld in zip(dark_defs, light_defs) if False) + "\n".join(light_defs) + "\n", 1)
open(ROOT + "tokens.css", "w").write(tokens)
json.dump({"roles": {n: [c[0], c[1]] for (cat, c), n in roles.items() if n in used_roles}, "worst": worst}, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "roles.json"), "w"), indent=1)
print("written")
