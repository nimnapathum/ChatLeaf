#!/bin/sh
# Runs the tests inside the Linux container. The project is only read; everything is written to a copy.
# Use: run.sh [firefox|chromium|all] [more words for Playwright, such as -g "part of a test name"]
cd /app || exit 1
for part in dist docs entrypoints public src store tests package.json tsconfig.json playwright.config.ts vitest.config.ts wxt.config.ts .wxt; do cp -rf "/project/$part" . || exit 1; done
status=0
which=${1:-all}
[ $# -gt 0 ] && shift
case "$which" in firefox | all) npx playwright test --config tests/firefox/playwright.config.ts "$@" || status=1 ;; esac
case "$which" in chromium | all) npx playwright test "$@" || status=1 ;; esac
exit $status
