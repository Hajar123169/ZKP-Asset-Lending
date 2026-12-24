#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
orderer_args
mkdir -p "$RUNTIME/packages"
for org in 1 2; do
  package_dir="$RUNTIME/packages/org$org"
  mkdir -p "$package_dir/code"
  printf '{"address":"chaincode%s:9999","dial_timeout":"10s","tls_required":false}\n' "$org" > "$package_dir/code/connection.json"
  printf '{"type":"ccaas","label":"assetlending_1"}\n' > "$package_dir/metadata.json"
  tar --sort=name --mtime='UTC 2020-01-01' --owner=0 --group=0 --numeric-owner -czf "$package_dir/code.tar.gz" -C "$package_dir/code" connection.json
  tar --sort=name --mtime='UTC 2020-01-01' --owner=0 --group=0 --numeric-owner -czf "$package_dir/package.tgz" -C "$package_dir" metadata.json code.tar.gz
  package_id="$(peer lifecycle chaincode calculatepackageid "$package_dir/package.tgz")"
  printf -v "CC_PACKAGE_ID_ORG$org" '%s' "$package_id"
  export "CC_PACKAGE_ID_ORG$org"
  use_org "$org"
  peer lifecycle chaincode queryinstalled --output json > "$RUNTIME/installed-org$org.json"
  if ! jq -e --arg id "$package_id" '.installed_chaincodes[]? | select(.package_id == $id)' "$RUNTIME/installed-org$org.json" >/dev/null; then
    peer lifecycle chaincode install "$package_dir/package.tgz"
  fi
done
printf 'CC_PACKAGE_ID_ORG1=%s\nCC_PACKAGE_ID_ORG2=%s\n' "$CC_PACKAGE_ID_ORG1" "$CC_PACKAGE_ID_ORG2" > "$RUNTIME/chaincode.env"
docker build --tag g10-fabric-v1-chaincode:1.0.0 "$FABRIC_DIR/chaincode"
"${COMPOSE[@]}" --profile chaincode up -d chaincode1 chaincode2
for org in 1 2; do
  ready=false
  for attempt in $(seq 1 30); do
    if docker exec "g10-fabric-v1-chaincode$org" node -e "const s=require('node:net').connect(9999,'127.0.0.1');s.on('connect',()=>{s.end();process.exit(0)});s.on('error',()=>process.exit(1));setTimeout(()=>process.exit(1),1000)" >/dev/null 2>&1; then ready=true; break; fi
    sleep 1
  done
  "$ready" || { docker logs "g10-fabric-v1-chaincode$org"; exit 1; }
done
definition=(-C "$CHANNEL_NAME" -n "$CC_NAME" --version "$CC_VERSION" --sequence "$CC_SEQUENCE" --init-required --signature-policy "AND('Org1MSP.peer','Org2MSP.peer')")
for org in 1 2; do
  use_org "$org"
  package_var="CC_PACKAGE_ID_ORG$org"
  if peer lifecycle chaincode queryapproved -C "$CHANNEL_NAME" -n "$CC_NAME" --output json > "$RUNTIME/approved-org$org.json" 2>/dev/null && jq -e --arg id "${!package_var}" --arg version "$CC_VERSION" --argjson sequence "$CC_SEQUENCE" '.source.Type.LocalPackage.package_id == $id and .version == $version and .sequence == $sequence' "$RUNTIME/approved-org$org.json" >/dev/null; then
    echo "Org$org already approved this definition and package."
  else
    peer lifecycle chaincode approveformyorg "${ORDERER_ARGS[@]}" "${definition[@]}" --package-id "${!package_var}"
  fi
done
use_org 1
peers=(--peerAddresses localhost:17051 --tlsRootCertFiles "$RUNTIME/crypto/peerOrganizations/org1.g10.example.com/peers/peer0.org1.g10.example.com/tls/ca.crt" --peerAddresses localhost:19051 --tlsRootCertFiles "$RUNTIME/crypto/peerOrganizations/org2.g10.example.com/peers/peer0.org2.g10.example.com/tls/ca.crt")
if peer lifecycle chaincode querycommitted -C "$CHANNEL_NAME" -n "$CC_NAME" --output json > "$RUNTIME/committed-definition.json" 2>/dev/null; then
  jq -e --arg version "$CC_VERSION" --argjson sequence "$CC_SEQUENCE" '.version == $version and .sequence == $sequence and .init_required' "$RUNTIME/committed-definition.json"
else
  peer lifecycle chaincode checkcommitreadiness "${definition[@]}" --output json | tee "$RUNTIME/commit-readiness.json"
  jq -e '.approvals.Org1MSP and .approvals.Org2MSP' "$RUNTIME/commit-readiness.json"
  peer lifecycle chaincode commit "${ORDERER_ARGS[@]}" "${definition[@]}" "${peers[@]}"
fi
if ! peer chaincode query -C "$CHANNEL_NAME" -n "$CC_NAME" -c '{"Args":["admin"]}' > "$RUNTIME/administrator.json" 2>/dev/null; then
  peer chaincode invoke "${ORDERER_ARGS[@]}" -C "$CHANNEL_NAME" -n "$CC_NAME" --isInit -c '{"Args":["InitLedger"]}' "${peers[@]}" --waitForEvent --waitForEventTimeout 60s
fi
peer lifecycle chaincode querycommitted -C "$CHANNEL_NAME" -n "$CC_NAME"
