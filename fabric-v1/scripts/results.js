import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../client/gateway.js';
const read = (name) => JSON.parse(readFileSync(path.join(ROOT, 'reports', name + '.json'), 'utf8'));
const tests = read('functional-tests'), demo = read('demo');
const rows = (report) => Object.entries(report.confirmationTimes).map(([name, times]) =>
  '| ' + name + ' | ' + times.count + ' | ' + times.meanMs.toFixed(3) + ' | ' +
  times.medianMs.toFixed(3) + ' | ' + times.p95Ms.toFixed(3) + ' | ' +
  times.minMs.toFixed(3) + ' | ' + times.maxMs.toFixed(3) + ' |').join('\n');
const evidence = tests.concurrencyEvidence.map((entry) =>
  '* ' + entry.name + ': ' + entry.transactions.map((tx) =>
    'validation code ' + tx.code + ', block ' + tx.blockNumber + ', transaction ' + tx.transactionId).join('; ') + '.').join('\n');
const demoTransactions = demo.transactions.filter((tx) => tx.successful).map((tx) =>
  '| ' + tx.function + ' | ' + tx.blockNumber + ' | ' + tx.confirmationMs.toFixed(3) + ' | ' + tx.transactionId + ' |').join('\n');
const content = [
  '# Fabric V1 — actual local execution results',
  '',
  'Generated from recorded network receipts on ' + new Date().toISOString() + '.',
  '',
  'Functional test run: ' + tests.runId + '. Passed: **' + tests.passed + '**; failed: **' + tests.failed + '**. The first 11 tests reproduce Ethereum V1. See functional-tests.tap for the Node test runner output and functional-tests.json for receipts and expected refusals.',
  '',
  'A001 demo completed: **' + demo.completed + '**. Started: ' + demo.startedAt + '. See demo.log and demo.json. The demo leaves A001 borrowed by Imane.',
  '',
  '## Functional test confirmation times (milliseconds)',
  '',
  '| Function | Valid commits | Mean | Median | p95 | Minimum | Maximum |',
  '|---|---:|---:|---:|---:|---:|---:|',
  rows(tests),
  '',
  '## A001 demo confirmation times (milliseconds)',
  '',
  '| Function | Valid commits | Mean | Median | p95 | Minimum | Maximum |',
  '|---|---:|---:|---:|---:|---:|---:|',
  rows(demo),
  '',
  '## Committed demo transactions',
  '',
  '| Function | Block | Confirmation ms | Transaction ID |',
  '|---|---:|---:|---|',
  demoTransactions,
  '',
  '## Concurrent transaction evidence',
  '',
  evidence,
  '',
  'Code 0 is VALID. Code 11 is MVCC_READ_CONFLICT. Both concurrent proposals were endorsed before either was submitted; one transaction in each pair committed successfully.',
  '',
  '## Measurement limits',
  '',
  'These are preliminary local WSL measurements, not a throughput benchmark. Each successful timing uses a monotonic clock from before endorsement through submission to a successful commit-status response from the connected peer. It includes the one-second orderer BatchTimeout, network and processing delays. Connections and certificates are loaded before timing. Commit status confirms the connected peer, not the arrival time at every peer.',
  '',
  'Only validation code 0 receipts enter timing summaries. Expected business-rule refusals fail at endorsement and have no committed block or confirmation time. The two manually prepared concurrency pairs appear above and are excluded from timing summaries. There is no Fabric gas measurement and no Caliper run.',
  '',
  'Raw evidence: functional-tests.json, functional-tests.tap, demo.json, demo.log, environment.log. restart.json records the persistence check when run. Ethereum reference output, when run separately: ethereum-tests.log and ethereum-demo.log.',
  '',
].join('\n');
writeFileSync(path.join(ROOT, 'reports/RESULTS.md'), content);
console.log(content);
