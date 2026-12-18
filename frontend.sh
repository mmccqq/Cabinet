#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build/frontend
if [ ! -d node_modules ]; then npm ci --no-audit --no-fund; fi
npm run check
node_modules/.bin/esbuild ui/main.tsx --bundle --minify --target=safari16 --outfile=build/frontend/desk.js
cp ui/index.html build/frontend/
