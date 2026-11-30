#!/bin/sh
# Lint, types and build, in that order. Silent on success; on failure it prints only what failed.
run() {
  out=$("$@" 2>&1) || { echo "$out" | tail -40; echo "FAILED: $*"; exit 1; }
}
# Next writes the route types (PageProps, LayoutProps) that tsc needs; a fresh clone has none until this runs.
run npx next typegen
run npx eslint --quiet
run npx tsc --noEmit --pretty false
# The phone's comment script loads the studio's anchor code, built from src/lib/anchor.ts.
run npx tsx scripts/build-anchor.ts
# The helper scripts (the terminal helper above all) are run with bare node and never built, so a typo in one only shows when it starts.
run sh -c 'for file in scripts/*.mjs; do node --check "$file" || exit 1; done'
run npx next build
echo "ok: lint, types, build"
