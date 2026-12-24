# Fabric V1 pilot — actual measurements

Session: pilot-20261224T161758245Z-eec9dc. Source commit: aaa1a385fca51ec8ba130c0c8fb34a07407afffe.

All results below come from real Caliper submissions and independent filtered-block validation. Original functional/demo reports were not overwritten.

| Requested TPS | Submitted | VALID | Fail/unconfirmed | Submitted TPS | VALID cohort TPS | VALID in-window TPS | Mean latency ms | p95 latency ms | Success % |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 30 | 30 | 0 | 1.000 | 1.000 | 1.000 | 1046.694 | 1063.662 | 100.000 |
| 5 | 152 | 152 | 0 | 5.067 | 5.067 | 5.000 | 651.876 | 1050.636 | 100.000 |
| 10 | 300 | 300 | 0 | 10.000 | 10.000 | 10.000 | 451.581 | 850.822 | 100.000 |
| 25 | 752 | 752 | 0 | 25.067 | 25.067 | 25.000 | 212.668 | 375.261 | 100.000 |
| 50 | 1500 | 1500 | 0 | 50.000 | 50.000 | 49.667 | 131.472 | 213.968 | 100.000 |

| Requested TPS | Component | Mean CPU % | Peak CPU % | Sampled peak RAM MiB | Samples | Errors |
|---:|---|---:|---:|---:|---:|---:|
| 1 | g10-fabric-v1-orderer | 0.344 | 0.484 | 40.363 | 30 | 0 |
| 1 | g10-fabric-v1-peer1 | 3.013 | 4.557 | 83.887 | 30 | 0 |
| 1 | g10-fabric-v1-peer2 | 2.684 | 3.894 | 83.262 | 30 | 0 |
| 1 | g10-fabric-v1-chaincode1 | 0.314 | 1.321 | 33.984 | 30 | 0 |
| 1 | g10-fabric-v1-chaincode2 | 0.294 | 1.841 | 34.422 | 30 | 0 |
| 1 | caliper-client | 1.632 | 4.016 | 307.297 | 30 | 0 |
| 5 | g10-fabric-v1-chaincode2 | 1.190 | 2.721 | 42.238 | 30 | 0 |
| 5 | g10-fabric-v1-peer2 | 4.021 | 5.665 | 101.566 | 30 | 0 |
| 5 | g10-fabric-v1-chaincode1 | 1.354 | 5.201 | 39.082 | 30 | 0 |
| 5 | g10-fabric-v1-orderer | 0.967 | 1.569 | 53.988 | 30 | 0 |
| 5 | g10-fabric-v1-peer1 | 5.474 | 7.744 | 103.246 | 30 | 0 |
| 5 | caliper-client | 5.895 | 10.978 | 323.145 | 30 | 0 |
| 10 | g10-fabric-v1-peer1 | 8.373 | 11.516 | 116.293 | 30 | 0 |
| 10 | g10-fabric-v1-peer2 | 5.366 | 7.101 | 116.445 | 30 | 0 |
| 10 | g10-fabric-v1-chaincode2 | 1.904 | 3.118 | 43.094 | 30 | 0 |
| 10 | g10-fabric-v1-chaincode1 | 2.121 | 3.296 | 45.266 | 30 | 0 |
| 10 | g10-fabric-v1-orderer | 1.597 | 2.172 | 72.609 | 30 | 0 |
| 10 | caliper-client | 11.222 | 19.920 | 338.527 | 30 | 0 |
| 25 | g10-fabric-v1-orderer | 3.608 | 4.758 | 105.340 | 30 | 0 |
| 25 | g10-fabric-v1-chaincode2 | 4.323 | 6.936 | 53.289 | 30 | 0 |
| 25 | g10-fabric-v1-peer1 | 17.611 | 26.500 | 130.316 | 30 | 0 |
| 25 | g10-fabric-v1-chaincode1 | 4.998 | 9.914 | 51.305 | 30 | 0 |
| 25 | g10-fabric-v1-peer2 | 10.360 | 14.503 | 127.527 | 30 | 0 |
| 25 | caliper-client | 25.309 | 65.541 | 372.109 | 30 | 0 |
| 50 | g10-fabric-v1-peer1 | 31.395 | 36.639 | 158.668 | 30 | 0 |
| 50 | g10-fabric-v1-chaincode2 | 7.593 | 10.347 | 52.180 | 30 | 0 |
| 50 | g10-fabric-v1-peer2 | 18.484 | 23.909 | 156.746 | 30 | 0 |
| 50 | g10-fabric-v1-chaincode1 | 8.820 | 11.062 | 52.344 | 30 | 0 |
| 50 | g10-fabric-v1-orderer | 6.968 | 11.394 | 137.000 | 30 | 0 |
| 50 | caliper-client | 38.269 | 53.946 | 389.371 | 30 | 0 |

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
