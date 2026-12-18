#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.cargo/bin:$PATH"
bash frontend.sh
node_modules/.bin/tauri build --bundles app
app="Agents Workflow.app"
bundle="src-tauri/target/release/bundle/macos/$app"
codesign --force --sign - "$bundle"
codesign --verify --strict "$bundle"
mkdir -p dist
if [ -d "dist/$app" ]; then
  mv "dist/$app" "build/previous-$(date +%s).app"
fi
ditto "$bundle" "dist/$app"
ditto -c -k --keepParent "dist/$app" dist/Agents-Workflow-macOS.zip
echo "dist/$app"
