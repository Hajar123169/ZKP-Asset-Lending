#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$(git branch --show-current)" == feature/pret-fabric-v1 ]]
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 22 ]]
mkdir -p .runtime
if [[ ! -f .runtime/npm/node_modules/npm/bin/npm-cli.js ]]; then
  npm install --prefix .runtime/npm --no-audit --no-fund npm@11.5.1
fi
local_npm="$PWD/.runtime/npm/node_modules/npm/bin/npm-cli.js"
[[ "$(node "$local_npm" --version)" == 11.5.1 ]]
node "$local_npm" ci --include=optional --ignore-scripts --no-audit --no-fund
node node_modules/@hyperledger/caliper-cli/caliper.js --version
