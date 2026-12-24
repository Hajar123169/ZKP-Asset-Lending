# Fabric V1 performance benchmark — no ZKP

> Le protocole formel est désormais confirmé : 8 emprunts de chauffe réussis, puis 60 secondes de mesure, 3 répétitions par charge. Voir [FORMAL_README.md](FORMAL_README.md). Les sections ci-dessous décrivent le pilote historique et son ancienne proposition formelle.

This package benchmarks the published Fabric V1 implementation using **Hyperledger Caliper 0.7.1** and its Fabric Gateway connector. It is separate from the application package. It does not redeploy chaincode, restart services, change channel configuration, reset ledgers, run the original demo/tests, or write into the existing `../reports/` directory.

The agreed **pilot** is:

| Setting | Value |
|---|---|
| Requested aggregate rates | 1, 5, 10, 25, 50 TPS |
| Excluded warm-up per load | 10 seconds |
| Strict measured window per load | 30 seconds |
| Repetitions | 1 |
| Caliper workers / authenticated borrowers | 2 / Hajar and Imane |
| Measured operation | successful borrowAsset |
| Baseline orderer BatchTimeout / MaxMessageCount | unchanged: 1s / 10 |
| Resource sampling | approximately 1 second |
| Formal execution | **pending Hajar's common-protocol confirmation** |

The proposed formal protocol is 60 seconds per load and three repetitions. Its load grid, identity/worker policy, warm-up and throughput definitions must be aligned with Ethereum before execution. No Ethereum performance results have been supplied or invented.

## Actual results

Every invocation creates a distinct directory under `results/` with a timestamp and random suffix. Open the pilot directory's `RESULTS.md`, `summary.csv` and `charts.html`. The files `throughput.svg`, `latency.svg`, `cpu.svg` and `ram.svg` are standalone comparative plots across Fabric load levels.

Directories starting with `smoke-` are short integration diagnostics, not performance pilot/formal measurements. An unsuccessful diagnostic remains present with `status.json` and any raw evidence that was obtained. Results and chart writers use exclusive file creation and refuse to overwrite an existing output.

The initial working tree already contained modifications to `../reports/demo.json` and `../reports/functional-tests.json`. Both those worktree versions, all other tracked source/report files and A001's demo state are protected by before/after checks. The benchmark does not replace those reports with another functional-test execution. Session metadata records the published commit, initial Git state and existing file hashes.

## Compatibility and pinned local installation

Official references:

- [Caliper Fabric connector compatibility](https://hyperledger-caliper.github.io/caliper/0.7.1/connectors/fabric-config/): the preferred `fabric:fabric-gateway` connector supports Fabric 2.4 and later with peer Gateway enabled. The baseline uses Fabric 2.5.17 and Raft.
- [Caliper installation and SDK binding](https://hyperledger-caliper.github.io/caliper/0.7.1/getting-started/installing-caliper/).
- Installed npm package metadata requires Node.js >=22 and npm >=11.5.1 for Caliper 0.7.1.

Pins in this package:

| Component | Version |
|---|---|
| @hyperledger/caliper-cli / core / fabric | 0.7.1 |
| @hyperledger/fabric-gateway | 1.10.0 |
| @grpc/grpc-js | 1.14.3 |
| npm bootstrap tool | 11.5.1 |
| Vega plotting | 6.2.0 |

The Fabric Gateway and gRPC versions match the application baseline. The Gateway SDK binding is installed explicitly through exact package dependencies; Caliper detects the installed SDK. No launch-time bind command installs a moving SDK version. All transitive dependencies are captured by this independent `package-lock.json`.

Run in WSL Ubuntu **as imane**, on `feature/pret-fabric-v1`, with the original network already running:

~~~bash
cd /home/imane/ZKP-Asset-Lending/fabric-v1/benchmark
npm run bootstrap
npm test
npm run pilot
~~~

The bootstrap script installs npm 11.5.1 under `.runtime/npm`, then executes the locked dependency installation with that local npm. It does not change the system's Node/npm or use sudo. The original application package and its npm lockfile are not modified.

To inspect the existing network without resetting it:

~~~bash
cd /home/imane/ZKP-Asset-Lending/fabric-v1
npm run status
~~~

The benchmark aborts if the expected network, certificates, administrator or borrower authorization hashes are unavailable. It never silently changes those baseline permissions. Resolve a genuine baseline issue before retrying.

A short integration diagnostic is available separately:

~~~bash
cd /home/imane/ZKP-Asset-Lending/fabric-v1/benchmark
node scripts/run.cjs smoke
~~~

Its warm-up and measured durations are 2 and 3 seconds. It verifies the connector, preparation, raw exports, Docker sampling, ledger validation and chart pipeline. Those numbers must not be quoted as pilot performance.

## What happens before and during a run

1. Verify the branch and record hashes of existing tracked files, package versions, host resources, Docker versions, container image IDs/limits, the original A001 state and current Git state.
2. Fetch the actual channel configuration using the official peer CLI and configtxlator. Assert that the deployed BatchTimeout is 1s and MaxMessageCount is 10. Only extracted settings and a block digest enter public metadata; the decoded block containing MSP certificates stays in ignored `.runtime/`.
3. Allocate unique asset IDs and decimal uint256 request IDs for each session, load, repetition, phase and worker. Workers have separate asset partitions; request IDs are also unique across identities and assets.
4. As the authenticated existing administrator, add all required assets and wait for VALID commit receipts. Provision a 15% margin plus four assets per worker per phase. Preparation concurrency is 20; its receipts and time interval are recorded separately.
5. Verify each phase's boundary assets are available. Verify Hajar and Imane already have the expected fictitious authorization hashes. Setup never reuses A001, old benchmark assets or consumed requests.
6. Start Caliper with exactly two local workers, using TLS to Org1's peer Gateway and the real generated signing identities. Both peer organizations endorse under the unchanged application policy.
7. Run the excluded warm-up followed by the measured round. Sample the orderer, both peers, both chaincode services and the Caliper manager/worker process tree.
8. Wait for outstanding client requests to finish. Read filtered blocks from the pre-run ledger height to the post-run head and match transaction IDs and validation codes independently of Caliper's success flag.
9. Export raw JSONL/CSV, summary JSON, per-component resource CSV, plots and a Markdown report. Verify original tracked files and A001 are unchanged.

Adding fictitious benchmark assets grows the persistent ledger and leaves successfully borrowed benchmark assets in that state. Later runs create new namespaces. There is no ledger or Docker-volume cleanup.

Caliper 0.7.1 retains its default five-second inter-round wait after draining warm-up transactions. The pilot does not remove that pause. It is visible in each original Caliper log and should also be aligned with Ethereum for the formal comparison.

Preparation and warm-up are not included in the borrowing measurements. Their raw evidence is still retained. Test credentials remain the documented fictitious `DEMO-HAJAR` and `DEMO-IMANE` codes, visible in transaction arguments as in V1. There is no ZKP, proof generation or proof verification phase.

## Metric definitions

- **Requested TPS:** the fixed-rate controller's aggregate target; it divides that rate among the workers.
- **Submitted TPS:** client borrow invocation starts inside the strict measured window, divided by its duration. This is actual client traffic, not an assumption that the target rate was achieved.
- **Ordered count:** measured transaction IDs actually found in committed blocks, whether valid or invalid. Client invocation counts and ordered counts are deliberately separate.
- **Confirmed VALID cohort TPS:** measured submissions independently found with ledger validation code 0, divided by the measured window. This includes their successful commits during drain.
- **Confirmed within-window TPS:** successful client commit-status observations occurring before the measured window ends, divided by the window duration.
- **Drain-adjusted VALID TPS:** valid cohort commits divided by elapsed time from the first measured invocation to the last cohort completion. This is closer to Caliper's report-style elapsed completion throughput.
- **Success rate:** independently validated code-0 cohort transactions divided by cohort submissions. Client failures, invalid validation codes and transactions without ledger evidence are recorded rather than treated as success.
- **Commit latency:** monotonic client time from immediately before the Caliper request until its commit-status result. It includes endorsement, ordering and commit notification. Only a successful client receipt that is independently found VALID enters latency statistics. Mean and nearest-rank p95 are reported. No proof-related duration is included or inferred.
- **CPU:** Docker CPU delta accounting with one logical core = 100%; a component can exceed 100%. The client process tree uses /proc CPU ticks. Means are weighted by sample intervals.
- **Peak RAM:** maximum observed memory usage among samples in the strict measurement window, in MiB. This is a sampled peak, not an instantaneous kernel high-water mark. Container memory includes cache; a working-set estimate is exported separately. Caliper client RAM sums manager/worker RSS and can double count shared pages.

The strict cohort starts at the earliest measured-round invocation across workers and lasts exactly the configured duration. Caliper's duration loop checks time before its rate controller sleeps, so an invocation can occur on or beyond a round's duration boundary. All such submissions remain in raw files and ledger validation; calls after the strict boundary are excluded from the cohort and counted as `boundaryExtraSubmissions`.

Caliper reports also contain its own send-rate and elapsed-throughput calculations. They may differ from strict-window metrics because of initial worker bursts, boundary calls, startup scheduling and drain. The CSV definitions above should be shared with Hajar before comparing chains.

## Reproduction and raw output layout

~~~text
results/<unique-session>/
  session.json                 protocol, environment, images, baseline hashes
  runs.json                    actual per-load summary objects
  status.json                  completion and baseline preservation status
  summary.csv                  throughput, latency, counts, success, drain
  resources-summary.csv        CPU and sampled RAM by component/load
  RESULTS.md                   actual tables and metric interpretation
  charts.html                  offline comparative figures
  throughput.svg latency.svg cpu.svg ram.svg
  tps-<load>-r<repetition>/
    run.json                   configured requested rate and durations
    preparation.json           prepared counts and setup timestamps
    preparation.jsonl          actual VALID addAsset receipts
    caliper-benchmark.json     exact workload round configuration
    caliper.log caliper.html   original Caliper output
    warmup-worker-*.jsonl      excluded warm-up submissions/completions
    measure-worker-*.jsonl     measured-round submissions/completions
    transactions.jsonl         all completions with independent ledger codes
    transactions.csv           raw transaction export
    ledger-validation.json    transaction IDs, actual blocks and codes
    resources.jsonl           raw component samples and collection errors
    summary.json               derived strict-cohort metrics
~~~

The runtime-only network file references existing private keys and certificates by path; it never embeds their contents in public configuration. Runtime files, bootstrap npm and node_modules remain Git ignored.

A concurrent benchmark is rejected by an exclusive local lock. If a process crashes, inspect the PID in `.runtime/benchmark.lock` before removing only that stale lock. Never delete ledgers or volumes to recover a benchmark.

The summary generator takes an explicit session path:

~~~bash
node scripts/summarize.cjs results/<session-id>
~~~

It refuses to overwrite existing summaries or charts. Normal runs generate these automatically.

## Formal protocol is pending

Do not run formal measurements until Hajar confirms the common protocol. The runner refuses formal mode without an explicit matching confirmation record.

After actual agreement, record the confirmed protocol using `protocol-approval.example.json` as a template, update the proposed `protocol.json` grid/warm-up if needed, then use:

~~~bash
npm run formal -- --approval /path/to/actually-confirmed-protocol.json
~~~

The confirmation must identify Hajar, the confirmation time, a shared protocol ID, the exact grid, 60-second windows, three repetitions and the shared warm-up duration. The example's null fields are deliberately not approval. Elapsed time or completion of a pilot does not authorize a formal run.

## Limits and pilot interpretation

This is a single-host WSL experiment. Fabric containers and the load generator share CPU, memory and storage; no new resource limits or CPU affinity are imposed. Sampling and JSONL recording add some overhead. Available RAM, cgroup limits and component images are recorded for each session.

At low rates, the unchanged 1-second BatchTimeout can dominate latency. As the rate grows, batches may reach MaxMessageCount=10 sooner, so latency can decrease rather than increase. The five requested pilot rates do not establish a saturation point. The runner stops scheduling higher loads if a completed load has less than 98% success or generates less than 90% of its requested TPS; partial results remain available.

Because ledgers are retained, database size, cache state and existing benchmark assets can differ between repetitions. Fresh namespaces prevent application conflicts but do not make the underlying ledger fresh. These conditions must be aligned or reported in the common comparison protocol.

No Ethereum source or voting code is changed; no formal execution, ZKP, Caliper-led deployment, Docker pruning, commit or push is performed by this package.
