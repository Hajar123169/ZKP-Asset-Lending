# Fabric V1 smoke — actual measurements

Session: smoke-20261224T161638644Z-e8ae83. Source commit: aaa1a385fca51ec8ba130c0c8fb34a07407afffe.

All results below come from real Caliper submissions and independent filtered-block validation. Original functional/demo reports were not overwritten.

| Requested TPS | Submitted | VALID | Fail/unconfirmed | Submitted TPS | VALID cohort TPS | VALID in-window TPS | Mean latency ms | p95 latency ms | Success % |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 4 | 4 | 0 | 1.333 | 1.333 | 0.667 | 1051.068 | 1054.088 | 100.000 |

| Requested TPS | Component | Mean CPU % | Peak CPU % | Sampled peak RAM MiB | Samples | Errors |
|---:|---|---:|---:|---:|---:|---:|
| 1 | g10-fabric-v1-peer2 | 3.092 | 3.773 | 57.988 | 3 | 0 |
| 1 | g10-fabric-v1-peer1 | 3.722 | 4.696 | 65.738 | 3 | 0 |
| 1 | g10-fabric-v1-chaincode2 | 0.694 | 1.492 | 34.031 | 3 | 0 |
| 1 | g10-fabric-v1-orderer | 0.364 | 0.412 | 27.867 | 3 | 0 |
| 1 | g10-fabric-v1-chaincode1 | 0.313 | 0.469 | 33.336 | 3 | 0 |
| 1 | caliper-client | 7.654 | 16.983 | 330.422 | 3 | 0 |

![Throughput across load levels](throughput.svg)

![Commit latency across load levels](latency.svg)

![CPU across load levels](cpu.svg)

![Sampled peak RAM across load levels](ram.svg)

## Protocol and interpretation

Each pilot load uses 10 seconds of excluded warm-up and a 30-second strict measurement window, one repetition, two Caliper workers. Formal runs remain pending Hajar confirmation of the common Ethereum/Fabric protocol (proposed: 60 seconds and three repetitions). Smoke runs, if present, are integration diagnostics and must not be interpreted as pilot results.

Submitted TPS counts client invocation starts inside the fixed window. VALID cohort TPS divides independently validated commits for those submissions by the requested window, including confirmations during drain. VALID in-window TPS counts successful client commit-status observations before the window closes. Drain-adjusted throughput divides cohort VALID commits by elapsed time through the last cohort completion. These are intentionally distinct quantities.

The window starts at the earliest measured-round invocation across workers; it ends exactly durationSeconds later. Caliper can issue an extra call at a duration boundary because its rate controller sleeps inside the duration loop. Such calls remain in raw files and ledger evidence but are excluded from the strict cohort, with boundaryExtraSubmissions reported. Setup, warm-up, post-run ledger reads and chart generation are excluded.

Latency uses a monotonic client timer from before the Caliper request through confirmed commit-status response; it includes endorsement, ordering and commit notification. Only transactions with a successful client receipt AND independently confirmed ledger validation code 0 enter latency statistics. p95 uses nearest rank. There is no ZKP generation, proof submission or proof verification timing.

BatchTimeout remains 1s; MaxMessageCount remains 10. Batching can lower latency as offered load increases. This pilot does not establish a saturation point or a maximum sustainable throughput. The load generator and all components share one WSL host; CPU values use one logical core = 100%. RAM peaks are maxima of approximately 1-second samples, not guaranteed instantaneous high-water marks; container RAM includes cache, with working-set estimates exported separately. Caliper client RAM sums process RSS and can double count shared pages.

Every attempt writes a new timestamped directory; partial failures remain intact. Raw transaction submissions/completions, preparation receipts, filtered-block validation codes, resource samples, Caliper logs/HTML, run configurations, and environment metadata are retained. No historical functional/demo measurements were regenerated.
