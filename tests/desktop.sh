#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"
bash frontend.sh
export MACOSX_DEPLOYMENT_TARGET=12.0
export TAURI_CONFIG='{"app":{"windows":[{"label":"main","visible":false,"width":1270,"height":820,"backgroundThrottling":"disabled"}]}}'
cargo build --manifest-path src-tauri/Cargo.toml --release --locked --features smoke
src-tauri/target/release/agents-workflow "--project=$PWD/examples/demo" "--project=$PWD"
