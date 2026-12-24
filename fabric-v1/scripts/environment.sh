#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
if [[ -f "$RUNTIME/chaincode.env" ]]; then set -a; source "$RUNTIME/chaincode.env"; set +a; fi
mkdir -p "$FABRIC_DIR/reports"
{
  date --utc --iso-8601=seconds
  printf '\nBranch and reference commit\n'
  git -C "$REPO_DIR" branch --show-current
  git -C "$REPO_DIR" rev-parse HEAD
  printf '\nSystem and runtime\n'
  uname -a
  cat /etc/os-release
  node --version
  npm --version
  docker --version
  docker info --format '{{.ServerVersion}}'
  docker compose version
  peer version
  printf '\nPinned upstream artifacts\n'
  cat "$FABRIC_DIR/versions.env"
  printf '\nRunning project services\n'
  "${COMPOSE[@]}" --profile chaincode ps
  printf '\nPeer ledger heights and committed definition\n'
  for org in 1 2; do
    use_org "$org"
    peer channel getinfo -c "$CHANNEL_NAME"
    peer lifecycle chaincode querycommitted -C "$CHANNEL_NAME" -n "$CC_NAME" --output json
  done
  printf '\nEthereum reference source hashes\n'
  sha256sum "$REPO_DIR/ethereum-v1/contracts/AssetLending.sol" "$REPO_DIR/ethereum-v1/test/AssetLending.js" "$REPO_DIR/ethereum-v1/scripts/demo.js"
  printf '\nExisting tracked files remain unchanged\n'
  git -C "$REPO_DIR" diff --exit-code -- . ':!fabric-v1'
} > "$FABRIC_DIR/reports/environment.log" 2>&1
cat "$FABRIC_DIR/reports/environment.log"
