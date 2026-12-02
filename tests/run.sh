#!/usr/bin/env bash
# Esegue i test end-to-end (Playwright + Chromium) con Supabase simulato.
# Requisiti: Node 18+, `npm i -D playwright && npx playwright install chromium`.
set -e
cd "$(dirname "$0")/.."
python3 -m http.server 8080 >/dev/null 2>&1 & SERVER=$!
trap 'kill $SERVER' EXIT
sleep 1
for t in pages orig cfg gift-b2b admin folio lab cs integ; do echo "== $t"; node "tests/e2e/$t.js"; done
