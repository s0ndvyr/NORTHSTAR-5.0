#!/usr/bin/env python3
"""Legacy 4.4 persistence lifecycle check (NS-MIG-004 / NS-DATA-006, 2026-11-29). Read-only.

Run from a Git checkout:  python3 docs/5.0.0/tooling/check-legacy-persistence-lifecycle.py

1. Finds every browser-storage call site in the legacy 4.4 runtime (scripts/*.js, index.html) and the native iOS shell:
   localStorage / sessionStorage getItem/setItem/removeItem/clear/key, indexedDB.open, IndexedDB object-store
   get/put/delete/clear, the premium.js `store` JSON helper, the NorthstarVault API, the document-storage API used by
   assignment-room.js, and WKWebsiteDataStore in Swift.
2. Requires each call site to be cited as `path:line` in §10 of SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md, and every
   citation there to point at a line that really contains a storage call.
3. Requires the legacy runtime to be unchanged since 71dced0 (NSX-028: frozen), so the line numbers stay valid.
It never modifies a file.
"""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True, check=True).stdout.strip())
DOC = ROOT / "docs/5.0.0/SOURCE-TREE-AND-PERSISTENCE-INVENTORY.md"
SECTION = "## 10. Legacy 4.4 persistence lifecycle"
FROZEN_SINCE = "71dced09382d8e9edaa304d028f3b32f2d34bc82"
LEGACY_PATHS = ["scripts", "index.html", "styles", "manifest.json", "canvas-bridge", "native", "tests", "wrangler.jsonc", "release.json"]

JS_CALL = re.compile(
    r"(?:local|session)Storage\)?\.(?:getItem|setItem|removeItem|clear|key)\("
    r"|indexedDB\.open\("
    r"|NorthstarVault\.(?:get|set|remove)\("
    r"|\bstore\.(?:get|set|put|delete|clear)\("
    r"|\bstorage\.(?:getDocument|getDraft|saveDocument|saveDraft|deleteDocument|deleteDraft)\("
    r"|objectStore\([^)]*\)\.(?:get|put|delete|clear)\("
)
SWIFT_CALL = re.compile(r"WKWebsiteDataStore\.|UserDefaults|HTTPCookieStorage")


def tracked(*paths):
    return subprocess.run(["git", "ls-files", *paths], capture_output=True, text=True, check=True, cwd=ROOT).stdout.split()


def call_sites():
    sites = {}
    for rel in tracked("scripts", "index.html"):
        if not rel.endswith((".js", ".html")):
            continue
        for number, line in enumerate((ROOT / rel).read_text(encoding="utf8", errors="replace").splitlines(), 1):
            if JS_CALL.search(line):
                sites[f"{rel}:{number}"] = line.strip()[:140]
    for rel in tracked("native"):
        if not rel.endswith(".swift"):
            continue
        for number, line in enumerate((ROOT / rel).read_text(encoding="utf8", errors="replace").splitlines(), 1):
            if SWIFT_CALL.search(line):
                sites[f"{rel}:{number}"] = line.strip()[:140]
    return sites


def main():
    problems = []
    changed = subprocess.run(["git", "diff", "--name-only", FROZEN_SINCE, "HEAD", "--", *LEGACY_PATHS], capture_output=True, text=True, cwd=ROOT).stdout.split()
    if changed:
        problems.append(f"legacy files changed since {FROZEN_SINCE[:7]} (NSX-028 frozen): {', '.join(changed)}")

    text = DOC.read_text(encoding="utf8")
    if SECTION not in text:
        print(f"FAILED: {DOC.relative_to(ROOT)} has no section starting '{SECTION}'")
        return 1
    section = text[text.index(SECTION):]
    following = re.search(r"\n## (?!10\.)", section[3:])
    if following:
        section = section[: following.start() + 3]
    cited = set(re.findall(r"`((?:scripts|native)/[\w./-]+|index\.html):(\d+)`", section))
    cited = {f"{path}:{line}" for path, line in cited}

    sites = call_sites()
    for site in sorted(set(sites) - cited, key=lambda s: (s.split(":")[0], int(s.split(":")[1]))):
        problems.append(f"storage call site not in the lifecycle table: {site}  {sites[site]}")
    for site in sorted(cited - set(sites)):
        problems.append(f"cited line has no storage call: {site}")

    if problems:
        print(f"Legacy persistence lifecycle check FAILED ({len(problems)}):")
        for problem in problems:
            print(" - " + problem)
        return 1
    files = len({site.split(':')[0] for site in sites})
    print(f"Legacy persistence lifecycle check passed: {len(sites)} storage call sites in {files} legacy files, all in the lifecycle table; legacy runtime unchanged since {FROZEN_SINCE[:7]}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
