#!/usr/bin/env bash
set -euo pipefail
FABRIC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_DIR="$(cd "$FABRIC_DIR/.." && pwd)"
[[ "$(git -C "$REPO_DIR" branch --show-current)" == feature/pret-fabric-v1 ]] || {
  echo "Refusing: switch to feature/pret-fabric-v1." >&2; exit 1;
}
source "$FABRIC_DIR/versions.env"
export PATH="$FABRIC_DIR/.tools/bin:$PATH"
export FABRIC_CFG_PATH="$FABRIC_DIR/.tools/config"
export FABRIC_VERSION
RUNTIME="$FABRIC_DIR/.runtime"
COMPOSE=(docker compose --project-name g10-fabric-v1 --file "$FABRIC_DIR/network/compose.yaml")
export FABRIC_RUNTIME="$RUNTIME"
export CHANNEL_NAME=assetlending
export CC_NAME=assetlending
export CC_VERSION=1.0.0
export CC_SEQUENCE=1
orderer_args() {
  ORDERER_ARGS=(-o localhost:17050 --ordererTLSHostnameOverride orderer.g10.example.com --tls --cafile "$RUNTIME/crypto/ordererOrganizations/g10.example.com/orderers/orderer.g10.example.com/tls/ca.crt")
}
use_org() {
  local org="$1" port=17051
  [[ "$org" == 1 || "$org" == 2 ]] || return 1
  [[ "$org" == 2 ]] && port=19051
  export CORE_PEER_LOCALMSPID="Org"$org"MSP"
  export CORE_PEER_MSPCONFIGPATH="$RUNTIME/crypto/peerOrganizations/org$org.g10.example.com/users/Admin@org$org.g10.example.com/msp"
  export CORE_PEER_TLS_ENABLED=true
  export CORE_PEER_TLS_ROOTCERT_FILE="$RUNTIME/crypto/peerOrganizations/org$org.g10.example.com/peers/peer0.org$org.g10.example.com/tls/ca.crt"
  export CORE_PEER_ADDRESS="localhost:$port"
}
wait_peer() {
  local org="$1"
  use_org "$org"
  for attempt in $(seq 1 40); do
    if peer channel list >/dev/null 2>&1; then return; fi
    sleep 1
  done
  echo "Peer org$org did not become ready" >&2
  return 1
}
