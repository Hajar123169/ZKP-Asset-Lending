# Groupe 10 — Fabric V1 asset lending, without ZKP

This directory reproduces the business rules of `../ethereum-v1/contracts/AssetLending.sol` using Node.js chaincode and the official Fabric Gateway client. Ethereum and voting sources remain unchanged. All identities, codes and assets are fictitious.

The implementation runs on a **real local Hyperledger Fabric network**, using two organizations, one peer per organization, one single-node Raft orderer, LevelDB and two independent Node chaincode services. Both organizations must endorse a write: `AND('Org1MSP.peer','Org2MSP.peer')`. The channel and chaincode are both named `assetlending`.

## Verified implementation and results

The actual test output, transaction IDs, block numbers and preliminary confirmation times are in [reports/RESULTS.md](reports/RESULTS.md), [functional-tests.tap](reports/functional-tests.tap), [functional-tests.json](reports/functional-tests.json) and [demo.json](reports/demo.json). There are **20 real-network tests**, including all 11 Ethereum tests. The extra tests cover input boundaries, reusable authorization codes, cross-asset replay, identity enforcement and concurrent transactions.

The unchanged Ethereum tests and demo were also run; see [ethereum-tests.log](reports/ethereum-tests.log) and [ethereum-demo.log](reports/ethereum-demo.log). [environment.log](reports/environment.log) records the actual environment and reference source hashes. [restart.json](reports/restart.json) records the persistence check on both peers.

These measurements are preliminary observations of this local WSL setup. They are not throughput results. The one-second orderer block timeout dominates sequential confirmation times. Fabric does not charge Ethereum gas.

## Pinned components

| Component | Pin |
|---|---|
| Fabric peer, orderer and CLI binaries | 2.5.17 |
| Official fabric-samples | commit 5789681b4f4d24e58fa40f19a69f5496892374b6 |
| Host Node.js | major 22; actual version recorded in environment.log |
| Chaincode Node.js image | 22.22.1-bookworm-slim |
| fabric-contract-api / fabric-shim | 2.5.8 |
| @hyperledger/fabric-gateway | 1.10.0 |
| @grpc/grpc-js | 1.14.3 |

Images are also pinned by immutable SHA-256 digests, and the binary and samples archives are checksum verified. Exact pins are in [versions.env](versions.env), [compose.yaml](network/compose.yaml), [Dockerfile](chaincode/Dockerfile), and the two npm lockfiles.

Official references: [Fabric installation](https://hyperledger-fabric.readthedocs.io/en/release-2.5/install.html), [Node chaincode compatibility](https://github.com/hyperledger/fabric-chaincode-node/blob/main/COMPATIBILITY.md), [Fabric Gateway](https://hyperledger.github.io/fabric-gateway/), [chaincode as a service](https://hyperledger-fabric.readthedocs.io/en/release-2.5/cc_service.html), [Fabric 2.5.17](https://github.com/hyperledger/fabric/releases/tag/v2.5.17).

Fabric CA is not required here: the official `cryptogen` binary issues local test certificates with Node OUs. These are authenticated X.509 identities, rather than names accepted from transaction arguments. No ZKP or Caliper is implemented.

## Requirements and working branch

Run every command below in **WSL Ubuntu as imane**, using the Linux filesystem. From Windows PowerShell, open the correct user with:

~~~powershell
wsl.exe -d Ubuntu -u imane
~~~

Then check the environment:

~~~bash
cd /home/imane/ZKP-Asset-Lending
test "$(git branch --show-current)" = feature/pret-fabric-v1
git status --short
uname -a
id
node --version
npm --version
docker --version
docker compose version
docker info
~~~

Requirements: Linux x86_64, Node.js 22, npm, Docker Engine, Compose v2, Bash, curl, tar, sha256sum, git, jq and Python 3. Docker must be accessible to the user. The scripts refuse to run on another Git branch. They do not use sudo or change system settings. If prerequisites or Docker access are missing, arrange the required system change separately before proceeding.

## Reproduce the complete implementation

From the repository root:

~~~bash
cd fabric-v1
npm run verify
~~~

This installs the pinned local tools and dependencies, starts the isolated network, deploys and initializes the chaincode, runs the real-network tests, runs the A001 demo, records the environment, and generates the results summary. A failure stops the script and returns a nonzero exit status. Execution logs and JSON receipts are written under `reports/`.

Run the same stages separately when troubleshooting:

~~~bash
cd /home/imane/ZKP-Asset-Lending/fabric-v1
npm run bootstrap
npm run up
npm run deploy
npm test
npm run demo
bash scripts/environment.sh
node scripts/results.js
npm run status
~~~

`bootstrap` downloads official Fabric binaries into `.tools/bin` and official samples into `.tools/fabric-samples`; it uses no global installation. It pulls exactly pinned images and uses `npm ci` when lockfiles exist. Tools, downloaded archives, generated private keys, channel artifacts, installed dependencies and local deployment state are Git ignored.

The local network uses a separate Compose project and Docker network named `g10-fabric-v1`. It does not execute the official samples' `network.sh down` or any global Docker cleanup.

| Service | WSL host endpoint |
|---|---|
| Org1 peer / Gateway, TLS | 127.0.0.1:17051 |
| Org2 peer / Gateway, TLS | 127.0.0.1:19051 |
| Orderer, TLS | 127.0.0.1:17050 |
| Orderer administration, mutual TLS | 127.0.0.1:17053 |
| Node chaincode services | Internal Docker network only; no published port |

Gateway TLS checks the peer hostname against its certificate. Client transaction signatures authenticate callers. Peer-to-orderer and peer-to-peer communication uses TLS. The peer-to-chaincode CCAAS connection uses plaintext gRPC confined to this local Docker network. The peers have no Docker socket mount.

## Identity mapping and administrator

| Client profile | Local MSP identity | Purpose |
|---|---|---|
| admin | Org1MSP / Admin@org1.g10.example.com | Immutable application administrator |
| hajar | Org1MSP / User1@org1.g10.example.com | Authorized borrower |
| imane | Org1MSP / User2@org1.g10.example.com | Authorized borrower |
| autre | Org1MSP / User3@org1.g10.example.com | Unregistered borrower in tests |
| org2admin | Org2MSP / Admin@org2.g10.example.com | Tests application permission boundaries |
| org2user | Org2MSP / User1@org2.g10.example.com | Tests authenticated cross-organization borrowing |

The chaincode computes the application identity from the signed proposal's MSP and X.509 identity: `MSPID::x509::subject::issuer`. Caller names and borrower IDs cannot be supplied to `borrowAsset` or `returnAsset`.

The lifecycle definition requires initialization. The deployment script initializes it with the authenticated Org1 administrator. `InitLedger` verifies Org1MSP and the certificate's admin OU, then saves that exact identity permanently. A second initialization is rejected. `addAsset` and `setAuthorization` check this saved identity. An Org2 administrator has no application admin privileges.

Generated signing keys remain under `.runtime/crypto` and are never included in reports or committed. This is a local test identity setup, not a production certificate enrollment or key-management deployment.

## Business rule equivalence

| Ethereum V1 | Fabric V1 behavior |
|---|---|
| addAsset(assetId, name) | Only saved administrator; nonempty ID and name; duplicate IDs rejected |
| setAuthorization(student, digest) | Only saved administrator; nonempty authenticated identity format; 32-byte SHA-256 digest |
| borrowAsset(assetId, demoCode, requestId) | Checks existence, availability, unused per-identity request, enrolled authorization and exact code hash, in the Ethereum order |
| returnAsset(assetId) | Only current signed borrower; works after authorization revocation |
| getAsset(assetId) | Returns name, available and borrower; unknown asset rejected |
| admin() | Returns the immutable administrator identity |
| authorizationHash(student) | Returns digest; unregistered identities return a zero digest |
| usedRequests(student, requestId) | Returns whether that identity's request was consumed |

Fabric represents a free asset's borrower as JSON `null`, corresponding to Ethereum's zero address. Identity strings replace Ethereum addresses. Request IDs are decimal strings covering the unsigned 256-bit range; parsing uses BigInt and normalizes leading zeros. They must not be converted to JavaScript Number.

The zero digest (`0x` followed by 64 zeroes) revokes new borrowing rights. The fictitious code can be reused by its holder with a new request ID. Failed borrowing attempts do not consume a request. Request IDs are scoped to the identity across **all assets**; different identities can use the same number.

State reads occur before writes. Fabric's MVCC validation prevents competing transactions endorsed against the same free asset or unused request from both committing. The automated tests endorse both competing proposals before submitting either and verify a VALID commit and an MVCC_READ_CONFLICT (code 11). They also verify that the invalid transaction did not consume the losing borrower's request.

The chaincode emits `AssetAdded`, `AuthorizationChanged`, `AssetBorrowed` and `AssetReturned`. Tests consume committed Gateway events and inspect the payload.

**No confidentiality claim:** fictitious codes such as `DEMO-HAJAR` and `DEMO-IMANE` are ordinary transaction arguments and appear in the ledger. SHA-256 comparison is direct authorization checking. This version has no zero-knowledge proof.

## Run the A001 demo

~~~bash
npm run demo
~~~

The demo registers A001 / Ordinateur portable, authorizes Hajar and Imane, then performs the Ethereum six-step scenario:

1. Verify A001 is available.
2. Hajar borrows it and receives a VALID commit receipt.
3. Reject Imane's double borrowing attempt.
4. Hajar returns it and receives a VALID receipt.
5. Reject Hajar's replayed request after the return.
6. Imane borrows it with her own request number.

The first run uses request 1 for each borrower. Because Fabric persists its ledger, a subsequent demo returns the preceding fictitious demo loan as its actual borrower and chooses the next request number unused by both identities. It leaves A001 borrowed by Imane. It does not reset the ledger or erase replay history.

Tests use distinct asset IDs and large, unique decimal request IDs instead of resetting the persistent chaincode. They restore authorization fixtures before each test. The tests run sequentially except for the two explicitly prepared concurrency cases.

## Use the Node Gateway CLI

~~~bash
node client/cli.js admin getIdentity
node client/cli.js hajar getIdentity
node client/cli.js admin admin
node client/cli.js admin getAsset A001
~~~

For an independent CLI exercise, use a new asset ID and request ID. These commands are executable together in Bash:

~~~bash
asset_id="CLI-$(date +%s%N)"
request_id="$(date +%s%N)"
hajar_id="$(node client/cli.js hajar getIdentity | node -e 'let s=""; process.stdin.on("data",d=>s+=d); process.stdin.on("end",()=>console.log(JSON.parse(s).id));')"
digest="$(node --input-type=module -e 'import {codeHash} from "./client/gateway.js"; console.log(codeHash("DEMO-HAJAR"));')"
node client/cli.js admin addAsset "$asset_id" "Tablette"
node client/cli.js admin setAuthorization "$hajar_id" "$digest"
node client/cli.js hajar borrowAsset "$asset_id" DEMO-HAJAR "$request_id"
node client/cli.js admin usedRequests "$hajar_id" "$request_id"
node client/cli.js hajar returnAsset "$asset_id"
node client/cli.js admin getAsset "$asset_id"
~~~

Expected failures are ordinary nonzero exits, for example:

~~~bash
node client/cli.js autre addAsset FORBIDDEN Tablette
~~~

`client/gateway.js` can also be imported. `openClient(profile)` returns `evaluate`, `submit`, `identity`, `eventFor` and `close`. Always close the client in a finally block. `submit` checks the committed status and throws on invalid commits; it returns the transaction ID, block, result and measured confirmation time for a successful commit.

## Inspect, stop and restart safely

~~~bash
npm run status
docker logs --tail 50 g10-fabric-v1-peer1
docker logs --tail 50 g10-fabric-v1-chaincode1
npm run down
npm run up
npm run deploy
~~~

`down` removes only this Compose project's containers and network. It retains the three named ledger volumes, generated MSP material and local artifacts. `up` and `deploy` reuse channel membership, installed packages, existing approvals, the committed definition and administrator. They can be repeated.

After a completed demo, reproduce the documented persistence check:

~~~bash
npm run down > reports/restart.log 2>&1
npm run up >> reports/restart.log 2>&1
npm run deploy >> reports/restart.log 2>&1
node scripts/check-persistence.js
~~~

It verifies the administrator, A001's loan on both peers, authorization hashes and consumed request 1. The helper assumes the documented A001 demo has completed. It records observations in `reports/restart.json`.

Do not remove `.runtime/crypto` while ledger volumes remain: those ledgers refer to the original MSP certificates. There is deliberately no global reset, Docker prune or volume-deletion command in this project. No unrelated containers, files or volumes are removed.

## Timing and reports

`submit` uses a monotonic timer from before endorsement through orderer submission and the connected peer's commit-status response. JSON receipts split endorsement, submission and commit waiting times. Only successful validation code 0 transactions enter the summary. Connection setup and certificate loading occur before timing.

Business-rule refusals are rejected during endorsement: their reports have no committed block or confirmation time. Manually staged concurrent pairs record their actual transaction IDs, blocks and validation codes separately from the sequential timing summary. The metric does not claim to measure simultaneous confirmation on every peer.

`npm run verify` refreshes the reports with the current actual execution. Preserve a copy of `reports/` first if retaining earlier measurements. To rerun the unchanged Ethereum reference separately:

~~~bash
cd /home/imane/ZKP-Asset-Lending/ethereum-v1
npm ci
npm test > ../fabric-v1/reports/ethereum-tests.log 2>&1
npm run demo > ../fabric-v1/reports/ethereum-demo.log 2>&1
~~~

## Layout

~~~text
fabric-v1/
  chaincode/             Node contract, Dockerfile, independent npm lockfile
  client/                Authenticated Gateway client, CLI and report helpers
  network/               Compose, cryptogen and channel configuration
  scripts/               Bootstrap, startup, deployment, demo and verification
  test/                  20 real-network functional and concurrency tests
  reports/               Actual logs, receipts, timing summaries and environment
  versions.env           Versions, archive checksums and immutable image pins
  .tools/                Ignored local Fabric binaries and official samples
  .runtime/              Ignored test keys, deployment artifacts and local logs
~~~

## Troubleshooting

- **Dubious Git ownership:** enter WSL as `imane`, the repository owner. No global safe.directory change is required.
- **Wrong branch:** return to feature/pret-fabric-v1 before invoking the scripts. No script commits, pushes, merges or switches branches.
- **DNS/download failure:** retry `npm run bootstrap`. It retries HTTP downloads and verifies archives; no DNS configuration is modified.
- **Docker permission denied:** check `id` and `docker info`. Resolve system permissions separately; these scripts never run sudo.
- **Port conflict:** the published ports above must be free. Stop the conflicting service only if it belongs to this project, or adapt this project's port configuration consistently. The scripts do not remove another application's resources.
- **Chaincode unavailable:** inspect both chaincode logs. The service needs explicit `--chaincode-address` and `--chaincode-id` arguments, populated by deployment. `deploy` waits for its internal listening ports.
- **Repeat deployment:** the script skips matching approvals and an already committed definition. A version or sequence mismatch is an error; implicit chaincode upgrades are not performed.
- **Reset needed:** preserve or retire this project's MSP material and corresponding ledger volumes together after deliberate review. Routine testing uses fresh IDs and does not need a reset.
