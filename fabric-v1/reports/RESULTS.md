# Fabric V1 — actual local execution results

Generated from recorded network receipts on 2026-12-24T13:49:05.363Z.

Functional test run: 1798120040686-17bdab. Passed: **20**; failed: **0**. The first 11 tests reproduce Ethereum V1. See functional-tests.tap for the Node test runner output and functional-tests.json for receipts and expected refusals.

A001 demo completed: **true**. Started: 2026-12-24T13:48:57.039Z. See demo.log and demo.json. The demo leaves A001 borrowed by Imane.

## Functional test confirmation times (milliseconds)

| Function | Valid commits | Mean | Median | p95 | Minimum | Maximum |
|---|---:|---:|---:|---:|---:|---:|
| addAsset | 22 | 1037.981 | 1034.988 | 1047.672 | 1030.909 | 1084.926 |
| setAuthorization | 43 | 1033.675 | 1032.934 | 1040.430 | 1028.174 | 1045.113 |
| borrowAsset | 16 | 1036.298 | 1035.837 | 1039.793 | 1031.566 | 1039.793 |
| returnAsset | 9 | 1033.109 | 1031.824 | 1038.687 | 1030.298 | 1038.687 |

## A001 demo confirmation times (milliseconds)

| Function | Valid commits | Mean | Median | p95 | Minimum | Maximum |
|---|---:|---:|---:|---:|---:|---:|
| returnAsset | 2 | 1036.451 | 1036.451 | 1040.152 | 1032.751 | 1040.152 |
| setAuthorization | 2 | 1036.071 | 1036.071 | 1040.376 | 1031.767 | 1040.376 |
| borrowAsset | 2 | 1037.912 | 1037.912 | 1038.006 | 1037.819 | 1038.006 |

## Committed demo transactions

| Function | Block | Confirmation ms | Transaction ID |
|---|---:|---:|---|
| returnAsset | 294 | 1040.152 | 867309a4531283278fdf159b8dc74e29158a72a6dec28fc56b07216ece51cca3 |
| setAuthorization | 295 | 1040.376 | 7d567889f46d488fec9f2075c7636caf78da0ed4c54eba780ef785516803c447 |
| setAuthorization | 296 | 1031.767 | 3bdf37209aa1a7812c1ff02d86516058b50ed01b9a144942b52fb5e47e842e67 |
| borrowAsset | 297 | 1038.006 | 99c70568c08af77cdc007e2498bd118ee25f35bfc90c1d2d42db4e797e3c3f7f |
| returnAsset | 298 | 1032.751 | d46cb1c08f31e96c95415968d8f89669428ab755f91efd4bfb40ca03f60c556a |
| borrowAsset | 299 | 1037.819 | b350c89daa112d19cc77356fdea98f7209aeb33e710ba0adcce377183e2d7147 |

## Concurrent transaction evidence

* MVCC actual commit evidence: validation code 11, block 288, transaction 0fc269b6d64ee46d0aebae7650784e18e3f22d15ff9c6cd27e4f6f57862724cd; validation code 0, block 288, transaction 15878f3da8c885233d3a77dc79ac05b2f3ae6e8dcbd5861e4959e262b3293fa0.
* Concurrent replay actual commit evidence: validation code 0, block 293, transaction 64c809784d29fac13a9858a20050c83271fbf7de6fadc4b7100a067682c5681c; validation code 11, block 293, transaction 5f9a100b1e5635a923db3a9732db7b9ba157914b64278bc662c145b30309db44.

Code 0 is VALID. Code 11 is MVCC_READ_CONFLICT. Both concurrent proposals were endorsed before either was submitted; one transaction in each pair committed successfully.

## Measurement limits

These are preliminary local WSL measurements, not a throughput benchmark. Each successful timing uses a monotonic clock from before endorsement through submission to a successful commit-status response from the connected peer. It includes the one-second orderer BatchTimeout, network and processing delays. Connections and certificates are loaded before timing. Commit status confirms the connected peer, not the arrival time at every peer.

Only validation code 0 receipts enter timing summaries. Expected business-rule refusals fail at endorsement and have no committed block or confirmation time. The two manually prepared concurrency pairs appear above and are excluded from timing summaries. There is no Fabric gas measurement and no Caliper run.

Raw evidence: functional-tests.json, functional-tests.tap, demo.json, demo.log, environment.log. restart.json records the persistence check when run. Ethereum reference output, when run separately: ethereum-tests.log and ethereum-demo.log.
