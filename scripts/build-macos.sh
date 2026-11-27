#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Darwin ]]; then
  echo 'Run this script on the Mac.' >&2
  exit 1
fi
if [[ -f "$HOME/.cargo/env" ]]; then source "$HOME/.cargo/env"; fi
for tool in node pnpm cargo git; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Missing $tool. Follow the macOS build section in README.md." >&2
    exit 1
  fi
done
xcode-select -p >/dev/null
node -e 'const [major,minor]=process.versions.node.split(".").map(Number); if(major<22 || (major===22 && minor<19)) { console.error("Node.js 22.19+ required"); process.exit(1); }'
if [[ "$(pnpm --version)" != 10.* ]]; then echo 'Install pnpm 10: npm install -g pnpm@10' >&2; exit 1; fi
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}"
mkdir -p build-logs
log="build-logs/macos-$(date +%Y%m%d-%H%M%S).log"
{
  date
  sw_vers
  uname -m
  node --version
  pnpm --version
  cargo --version
  rustc --version
  xcode-select -p
  pnpm install --frozen-lockfile
  pnpm test
  pnpm build
  cargo test --locked --lib
  pnpm tauri build --bundles app
} 2>&1 | tee "$log"
echo "Build log: $log"
echo 'App: src-tauri/target/release/bundle/macos/Mermaid Spaces.app'
echo 'Run: open "src-tauri/target/release/bundle/macos/Mermaid Spaces.app"'
