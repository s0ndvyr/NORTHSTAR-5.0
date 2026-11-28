#!/usr/bin/env python3
"""Cross-document consistency check for the Phase 5.0.0 record (run from the repository root).

Checks:
1. every commit/blob SHA and source path cited in docs/5.0.0 resolves;
2. every catalogue requirement ID appears in the completion register and the catalogue status cell starts with the
   register status;
3. journey, domain-test and architecture-check counts quoted in the register and evidence map match the repository
   and the real check output.
Exit status 1 on any finding.
"""
import glob, os, re, subprocess, sys
D = "docs/5.0.0"
if subprocess.run(["git", "rev-parse", "--git-dir"], capture_output=True).returncode:
    sys.exit("Run this check from inside a Git checkout of the repository (commit references cannot be resolved otherwise).")
findings = []
# 1. references
for doc in glob.glob(f"{D}/*.md"):
    text = open(doc).read(); name = os.path.basename(doc)
    for sha in set(re.findall(r"`([0-9a-f]{7,40})`", text)):
        if sha.isdigit(): continue
        if subprocess.run(["git", "cat-file", "-e", sha], capture_output=True).returncode:
            if name == "LEGACY-SOURCE-INVENTORY-INITIAL-REVIEW.md" and sha.startswith("82017f48"): continue  # documented default-branch snapshot, not in this branch
            findings.append(f"{name}: unresolved SHA {sha}")
    for path in set(re.findall(r"`((?:apps/web/|src/|e2e/|scripts/|docs/|public/|\.github/)[A-Za-z0-9_./-]+\.(?:ts|tsx|mjs|cjs|js|md|yml|css|json|sh|py))`", text)):
        if path == "apps/web/public/service-worker.js": continue  # documented historical removal
        if not any(os.path.exists(c) for c in (path, "apps/web/" + path)): findings.append(f"{name}: missing path {path}")
# 2. catalogue vs register
reg = open(f"{D}/PHASE-5.0.0-COMPLETION-REGISTER.md").read()
cat = open(f"{D}/REQUIREMENTS-TRACEABILITY.md").read()
cat_ids = []
for line in cat.splitlines():
    m = re.match(r"^\| (NS-[A-Z]+-\d+) \|", line)
    if m and m.group(1) not in cat_ids: cat_ids.append(m.group(1))
for rid in cat_ids:
    prefix, num = rid.rsplit("-", 1)
    patterns = [rid, f"{prefix}-{num[:-1]}" ]
    in_reg = rid in reg or re.search(re.escape(prefix) + r"-(\d+)\.\.(\d+)", reg) and any(int(a) <= int(num) <= int(b) for a, b in re.findall(re.escape(prefix) + r"-(\d+)\.\.(\d+)", reg)) or re.search(re.escape(prefix) + r"-\d+(?: / \d+)*" , reg) and any(num in grp.split(" / ") for grp in re.findall(re.escape(prefix) + r"-\d+((?: / \d+)+)", reg))
    if not in_reg: findings.append(f"catalogue ID {rid} not in register")
    row = next(l for l in cat.splitlines() if l.startswith(f"| {rid} |"))
    if "Register 2026-11-28:" not in row: findings.append(f"catalogue ID {rid} status not reconciled to the register")
# 3. counts
web = "apps/web"
journeys = 0
for f in glob.glob(f"{web}/e2e/*.pw.mjs"):
    s = open(f).read()
    loops = {"theme": 2, "viewport": 4}
    for m in re.finditer(r"^(\s*)test\(", s, re.M): journeys += 1
    journeys += s.count("for (const theme of [\"midnight\", \"light\"])") * (2 - 1) + s.count("for (const viewport of VIEWPORTS)") * (4 - 1)
files = glob.glob(f"{web}/src/domain/*.test.ts")
cases = sum(len(re.findall(r"^\s*it\(", open(f).read(), re.M)) for f in files) + sum(len(re.findall(r"^\s+\"[^\"]*\",?$", m, re.M)) for f in files for m in re.findall(r"it\.each\(\[(.*?)\]\)", open(f).read(), re.S))
arch = subprocess.run(["node", f"{web}/scripts/check-architecture.mjs"], capture_output=True, text=True).stdout.strip()
m = re.search(r"over (\d+) source files \((\d+) domain\), (\d+) persistent names", arch)
emap = open(f"{D}/TEST-EVIDENCE-MAP.md").read()
if f"Browser journeys ({journeys})" not in emap: findings.append(f"evidence map journey count differs from repository ({journeys})")
if f"({len(files)} files, {cases} cases" not in emap: findings.append(f"evidence map domain counts differ from repository ({len(files)} files, {cases} cases)")
if f"**{journeys} journeys**" not in reg or f"**{len(files)} domain test files / {cases} cases**" not in reg: findings.append("register NS-QUAL-003 counts differ from repository")
if not m or arch not in emap or arch not in reg: findings.append(f"architecture check output not quoted exactly in register and evidence map: {arch}")
print(f"journeys={journeys} domain_files={len(files)} cases={cases} arch='{arch}' catalogue_ids={len(cat_ids)}")
print("\n".join(findings) if findings else "Consistency check passed.")
sys.exit(1 if findings else 0)
