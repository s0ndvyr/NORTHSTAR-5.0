#!/bin/sh
# Runs src/domain/*.test.ts under a ~20-line vitest-compatible SHIM (vitest-shim/), not real Vitest.
# Supports only the API these tests use. A pass here is corroboration, not a project test result.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=$(mktemp -d)
mkdir -p "$WORK/src/domain" "$WORK/node_modules/vitest"
cp "$HERE"/../../src/domain/*.ts "$WORK/src/domain/"
cp "$HERE"/vitest-shim/* "$WORK/node_modules/vitest/"
cat > "$WORK/main.mjs" <<'JS'
import "vitest";
import fs from "node:fs";
for (const f of fs.readdirSync("src/domain").filter(f => f.endsWith(".test.ts"))) await import("./src/domain/" + f);
await globalThis.__run();
JS
cd "$WORK" && tsx main.mjs
