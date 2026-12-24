# Fabric V1 benchmark — final pre-commit audit

Audit passed. The 15 recorded formal experiments were verified without rerunning them or overwriting measurements.

- Branch: feature/pret-fabric-v1.
- Formal session: formal-20261224T172334188Z-43f849.
- 16,380 measured requests; 120 excluded warm-up transactions.
- 16,311 in-window confirmations; 69 drain confirmations; zero failed/unconfirmed transactions and zero late submissions.
- All 16,500 transaction IDs, block numbers and validation codes matched the live Fabric ledger in an authenticated read-only scan.
- All transaction, experiment, load and resource CSVs matched their JSON sources.
- Dashboard KPIs, all 15 experiment rows, aggregates, CPU/RAM values, 41 links and all 19 ZIP members were verified.
- The documented locked local dependency installation and all six benchmark unit tests passed.
- Regenerating the report in an ignored temporary copy reproduced six text artifacts and six SVGs byte-for-byte, plus identical pixels in all six PNGs.
- Historical functional, pilot, diagnostic and formal reports were preserved byte-for-byte.
- Collection source hashes, original certificates, channel configuration, A001, images and resource limits passed the read-only formal audit.
- Candidate source, text results and the export archive contained no private keys, certificate bodies, access tokens or authenticated download URLs.
- Installed dependencies, generated identities, wallets and runtime artifacts remain ignored by Git.
- Only safe benchmark deliverables are staged. The pre-existing edits to fabric-v1/reports/demo.json and fabric-v1/reports/functional-tests.json remain unstaged.
- No commit or push was performed.

Original whitespace in raw execution logs is retained. Source whitespace and syntax checks pass. Detailed counts and reproducibility fingerprints are in PRECOMMIT_AUDIT.json.

## Repeat the read-only checks

~~~bash
cd /home/imane/ZKP-Asset-Lending/fabric-v1/benchmark
npm test
npm run formal:audit -- results/formal-20261224T172334188Z-43f849 --verify-only
python3 scripts/verify-exports.py results/formal-20261224T172334188Z-43f849
node scripts/verify-ledger.cjs results/formal-20261224T172334188Z-43f849
~~~

These commands do not submit benchmark borrowing transactions or replace historical reports. The live checks require the existing Fabric network and local authenticated credentials.
