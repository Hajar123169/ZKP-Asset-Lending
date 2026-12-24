# Pilot observations and shared-protocol handoff

Actual session: pilot-20261224T161758245Z-eec9dc. Caliper 0.7.1; Fabric 2.5.17; no ZKP.

Across the five strict 30-second windows: 2734 submitted requests, 2734 independently confirmed VALID commits, and 0 failed/unconfirmed transactions. Audit passed: true.

No throughput saturation was observed through 50 requested TPS in this pilot. This does not establish maximum sustainable throughput. The lower-load latency pattern is consistent with the unchanged 1-second orderer batch timeout; reaching 10 messages earlier at higher rates reduces batching delay. CPU samples do not show a fully occupied core for any individual component at 50 TPS.

| Component at 50 TPS | Mean CPU % | Peak CPU % | Sampled peak RAM MiB |
|---|---:|---:|---:|
| g10-fabric-v1-peer1 | 31.395 | 36.639 | 158.668 |
| g10-fabric-v1-chaincode2 | 7.593 | 10.347 | 52.180 |
| g10-fabric-v1-peer2 | 18.484 | 23.909 | 156.746 |
| g10-fabric-v1-chaincode1 | 8.820 | 11.062 | 52.344 |
| g10-fabric-v1-orderer | 6.968 | 11.394 | 137.000 |
| caliper-client | 38.269 | 53.946 | 389.371 |

One logical core = 100%; memory peaks use approximately 1-second samples. Client RSS sums manager/worker processes. Values are observations on the shared WSL host, not isolated component capacity limits.

At 5 and 25 requested TPS the strict cohort contains 152 and 752 submissions rather than the nominal 150 and 750. The actual timestamps, worker startup bursts and duration-boundary behavior are retained in the raw data; rates were not forced to equal their requested targets. Other out-of-window calls remain in raw evidence but are excluded from the strict cohort.

The pilot kept Caliper default behavior, including a five-second idle pause after warm-up drains before the measured round. Preparation, warm-up, that pause, drain accounting and post-run validation are recorded separately. The exact common formal warm-up/pause policy remains to be confirmed.

## Hajar confirmation needed before formal execution

Proposed common grid: 1, 5, 10, 25, 50 requested TPS; 60-second windows; three repetitions per load. Align the number of workers/accounts, 10-second warm-up and inter-round pause, offered-load pacing, strict-window/cohort/drain throughput definitions, commit/finality receipt semantics, host resources, persisted-ledger policy and sample interval before comparing Ethereum and Fabric.

No formal run was executed. The approval template remains unapproved. No Ethereum benchmark values have been supplied or inferred.

## Evidence and known limitation

AUDIT.json checks original tracked files, A001, the actual channel configuration block, unique assets/requests, raw-summary recomputation, ledger validation codes and six-component resource coverage. There are no unresolved execution blockers for this pilot. Formal execution is pending the shared protocol confirmation.

One earlier smoke attempt failed before workload submission because configtxlator could not reopen a Node child-process stdout pipe; the decoder was changed to use an ignored output file. The failed diagnostic status and the successful smoke run are preserved separately and excluded from pilot performance.

Reproduce from benchmark/: npm run bootstrap; npm test; npm run pilot. Every execution creates a new results directory. Full commands and metric definitions are in ../../README.md relative to this result directory.
