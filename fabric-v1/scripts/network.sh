#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
if [[ -f "$RUNTIME/chaincode.env" ]]; then set -a; source "$RUNTIME/chaincode.env"; set +a; fi
case "$1" in
  up)
    command -v cryptogen >/dev/null || { echo 'Run npm run bootstrap first'; exit 1; }
    mkdir -p "$RUNTIME"
    if [[ ! -d "$RUNTIME/crypto" ]]; then
      cryptogen generate --config="$FABRIC_DIR/network/crypto-config.yaml" --output="$RUNTIME/crypto"
    fi
    if [[ ! -f "$RUNTIME/$CHANNEL_NAME.block" ]]; then
      FABRIC_CFG_PATH="$FABRIC_DIR/network" configtxgen -profile AssetLending -channelID "$CHANNEL_NAME" -outputBlock "$RUNTIME/$CHANNEL_NAME.block"
    fi
    "${COMPOSE[@]}" up -d orderer peer1 peer2
    admin_tls="$RUNTIME/crypto/ordererOrganizations/g10.example.com/orderers/orderer.g10.example.com/tls"
    admin_args=(-o localhost:17053 --ca-file "$admin_tls/ca.crt" --client-cert "$admin_tls/server.crt" --client-key "$admin_tls/server.key")
    ready=false
    for attempt in $(seq 1 40); do
      if osnadmin channel list "${admin_args[@]}" > "$RUNTIME/orderer-channels.txt" 2>&1; then ready=true; break; fi
      sleep 1
    done
    "$ready" || { cat "$RUNTIME/orderer-channels.txt"; exit 1; }
    if ! grep -q "\"name\": \"$CHANNEL_NAME\"" "$RUNTIME/orderer-channels.txt"; then
      osnadmin channel join --channelID "$CHANNEL_NAME" --config-block "$RUNTIME/$CHANNEL_NAME.block" "${admin_args[@]}"
    fi
    for org in 1 2; do
      wait_peer "$org"
      if ! peer channel list | grep -qx "$CHANNEL_NAME"; then
        peer channel join -b "$RUNTIME/$CHANNEL_NAME.block"
      fi
    done
    "${COMPOSE[@]}" ps
    ;;
  down)
    # No volume deletion, image pruning, or global container cleanup.
    "${COMPOSE[@]}" --profile chaincode down --timeout 20
    ;;
  status)
    "${COMPOSE[@]}" --profile chaincode ps -a
    for org in 1 2; do use_org "$org"; peer channel getinfo -c "$CHANNEL_NAME"; done
    ;;
  *) echo 'Usage: network.sh up|down|status' >&2; exit 1 ;;
esac
