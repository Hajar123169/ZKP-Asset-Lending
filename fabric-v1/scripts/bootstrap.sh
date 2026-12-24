#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
[[ "$(uname -sm)" == "Linux x86_64" ]] || { echo "Requires Linux x86_64 (WSL Ubuntu)."; exit 1; }
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 22 ]] || { echo "Use Node.js 22."; exit 1; }
for tool in curl tar sha256sum git docker python3 jq; do command -v "$tool" >/dev/null; done
docker compose version
docker info >/dev/null
mkdir -p "$FABRIC_DIR/.tools/downloads" "$RUNTIME" "$FABRIC_DIR/reports"
cd "$FABRIC_DIR/.tools"
archive="downloads/hyperledger-fabric-linux-amd64-$FABRIC_VERSION.tar.gz"
if [[ ! -f "$archive" ]]; then
  curl --fail --location --retry 4 --connect-timeout 20 "https://github.com/hyperledger/fabric/releases/download/v$FABRIC_VERSION/hyperledger-fabric-linux-amd64-$FABRIC_VERSION.tar.gz" -o "$archive.tmp"
  mv "$archive.tmp" "$archive"
fi
echo "$FABRIC_SHA256  $archive" | sha256sum --check
tar -xzf "$archive" --no-same-owner
if [[ ! -f fabric-samples/.g10-samples-commit ]]; then
  curl --fail --location --retry 4 --connect-timeout 20 "https://codeload.github.com/hyperledger/fabric-samples/tar.gz/$SAMPLES_COMMIT" -o downloads/fabric-samples.tar.gz
  echo "$SAMPLES_SHA256  downloads/fabric-samples.tar.gz" | sha256sum --check
  mkdir -p fabric-samples
  tar -xzf downloads/fabric-samples.tar.gz --strip-components=1 --no-same-owner -C fabric-samples
  printf '%s\n' "$SAMPLES_COMMIT" > fabric-samples/.g10-samples-commit
fi
[[ "$(cat fabric-samples/.g10-samples-commit)" == "$SAMPLES_COMMIT" ]]
echo "$SAMPLES_SHA256  downloads/fabric-samples.tar.gz" | sha256sum --check
for image in "$IMAGE_PEER" "$IMAGE_ORDERER" "$IMAGE_NODE"; do docker pull "$image"; done
cd "$FABRIC_DIR"
if [[ -f package-lock.json ]]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi
cd chaincode
if [[ -f package-lock.json ]]; then npm ci --omit=dev --no-audit --no-fund; else npm install --omit=dev --no-audit --no-fund; fi
peer version
printf 'Samples pinned at %s\n' "$SAMPLES_COMMIT"
