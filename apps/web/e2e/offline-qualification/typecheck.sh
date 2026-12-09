#!/bin/sh
# Interim strict typecheck WITHOUT installed dependencies. Not `tsc -b`: React, router, framer-motion, lucide-react and
# vitest are replaced by loose declarations, so JSX props and event-handler parameter types are NOT checked
# (noImplicitAny is relaxed for the UI files for that reason). Catches wrong names, unused locals/params, domain types.
set -e
cd "$(dirname "$0")/../../src"
H=../e2e/offline-qualification
FLAGS="--ignoreConfig --strict --noUnusedLocals --noUnusedParameters --noFallthroughCasesInSwitch --verbatimModuleSyntax --noEmit --target es2022 --module esnext --moduleResolution bundler --lib es2022,dom,dom.iterable --skipLibCheck"
tsc $FLAGS $H/vitest-stub.d.ts domain/*.ts && echo "domain + tests: 0 errors"
tsc $FLAGS --noImplicitAny false --jsx react-jsx $H/typecheck-stubs.d.ts main.tsx App.tsx StorageHealthPanel.tsx StorageRecoveryBanner.tsx && echo "UI files (stubbed React): 0 errors"
