#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
cd "$FABRIC_DIR"
mkdir -p reports
bash scripts/bootstrap.sh 2>&1 | tee reports/bootstrap.log
bash scripts/network.sh up 2>&1 | tee reports/network-up.log
bash scripts/deploy.sh 2>&1 | tee reports/deployment.log
npm test 2>&1 | tee reports/functional-tests.tap
npm run demo 2>&1 | tee reports/demo.log
bash scripts/environment.sh
node scripts/results.js
