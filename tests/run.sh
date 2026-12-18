#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"
bash frontend.sh
node_modules/.bin/esbuild tests/model.ts --platform=node --bundle --outfile=build/model.cjs
node build/model.cjs
cargo test --release --locked --manifest-path src-tauri/Cargo.toml
