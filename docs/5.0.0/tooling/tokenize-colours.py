import re, math, colorsys, collections, json, sys
SRC = sys.argv[1]
FILES = ["styles.css", "workspaces.css"]
COL = re.compile(r'#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)')
def parse(c):
    c = c.lower()
    if c.startswith('#'):
        h = c[1:]
        if len(h) in (3, 4): h = ''.join(x * 2 for x in h)
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)), (round(int(h[6:8], 16) / 255, 3) if len(h) == 8 else 1.0)
    p = [x for x in re.split(r'[ ,/()]+', c[c.index('(') + 1:]) if x]
    a = p[3] if len(p) > 3 else "1"
    a = float(a[:-1]) / 100 if a.endswith('%') else float(a)
    return tuple(round(float(x)) for x in p[:3]), a
def lab(rgb):
    def f(v): v /= 255; return v / 12.92 if v <= 0.04045 else ((v + .055) / 1.055) ** 2.4
    r, g, b = [f(x) for x in rgb]
    X = (r * .4124 + g * .3576 + b * .1805) / .95047; Y = r * .2126 + g * .7152 + b * .0722; Z = (r * .0193 + g * .1192 + b * .9505) / 1.08883
    t = lambda v: v ** (1 / 3) if v > 0.008856 else 7.787 * v + 16 / 116
    return (116 * t(Y) - 16, 500 * (t(X) - t(Y)), 200 * (t(Y) - t(Z)))
texts = {f: open(f"{SRC}/{f}").read() for f in FILES}
# role of each occurrence (for naming and documentation)
ROLE = lambda prop: "text" if prop in ("color", "caret-color", "fill", "stroke") else "surface" if prop.startswith("background") else "border" if prop.startswith("border") or prop.startswith("outline") else "shadow" if "shadow" in prop else "custom" if prop.startswith("--") else "other"
occ = []
for f, s in texts.items():
    for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', s):
        sel, body = m.group(1), m.group(2)
        theme = "light" if 'data-theme="light"' in sel else "base"
        for d in body.split(';'):
            if ':' not in d: continue
            prop = d.split(':', 1)[0].strip()
            for c in COL.findall(d.split(':', 1)[1]): occ.append((parse(c)[0], ROLE(prop), theme))
freq = collections.Counter(o[0] for o in occ)
# Text colours were tuned for WCAG contrast, so they are kept exact. Only colours never used as text are merged.
text_colours = {o[0] for o in occ if o[1] == "text"}
reps = list(text_colours)
for rgb, _ in freq.most_common():
    if rgb in text_colours: continue
    L = lab(rgb)
    if not any(math.dist(L, lab(r)) < 2.0 for r in reps): reps.append(rgb)
def rep_of(rgb):
    if rgb in text_colours: return rgb
    L = lab(rgb); return min(reps, key=lambda r: math.dist(L, lab(r)))
mapping = {rgb: rep_of(rgb) for rgb in freq}
maxde = max(math.dist(lab(k), lab(v)) for k, v in mapping.items())
FAMILIES = [(15, "red"), (40, "orange"), (65, "amber"), (90, "lime"), (150, "green"), (185, "teal"), (200, "cyan"), (250, "blue"), (290, "indigo"), (330, "violet"), (360, "red")]
def name(rgb):
    h, l, s = colorsys.rgb_to_hls(*[c / 255 for c in rgb])
    L, A, B = lab(rgb); chroma = math.hypot(A, B)
    fam = "white" if L > 99 else "black" if L < 1 else "slate" if chroma < 12 else next(n for lim, n in FAMILIES if h * 360 <= lim)
    return f"--ns-{fam}-{round(L):02d}"
names = {}
used = set()
for r in sorted(reps, key=lambda r: (name(r), r)):
    n = name(r); base = n; k = 0
    while n in used: k += 1; n = f"{base}{'abcdefghijklmnopqrstuvwxyz'[k - 1]}"
    used.add(n); names[r] = n
def replace(m):
    rgb, a = parse(m.group(0)); tok = names[mapping[rgb]]
    return f"rgb(var({tok}))" if a >= 1 else f"rgb(var({tok}) / {('%.3f' % a).rstrip('0').rstrip('.') if a > 0 else '0'})"
for f, s in texts.items():
    open(f"{SRC}/{f}", "w").write(COL.sub(replace, s))
roles = collections.defaultdict(collections.Counter)
for rgb, role, theme in occ: roles[names[mapping[rgb]]][f"{theme}:{role}"] += 1
json.dump({"tokens": {n: list(r) for r, n in names.items()}, "roles": {k: dict(v) for k, v in roles.items()}, "maxDeltaE": maxde, "distinctBefore": len(freq), "occurrences": len(occ)}, open(sys.argv[2], "w"), indent=0)
print("distinct before", len(freq), "tokens", len(reps), "max dE", round(maxde, 2), "occurrences", len(occ))
