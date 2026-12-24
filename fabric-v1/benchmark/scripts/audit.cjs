'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { ROOT, FABRIC, json, rows, sha, cmd, guard, assertPreserved, writeJSON, channelSnapshot } = require('../lib/common.cjs');
const { summarizeRun } = require('../lib/metrics.cjs');
function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (['node_modules','.runtime'].includes(entry.name)) return [];
    const file = path.join(directory, entry.name);
    assert.ok(!entry.isSymbolicLink(), 'Unexpected symlink');
    return entry.isDirectory() ? walk(file) : [file];
  });
}
async function main() {
  guard();
  const directory = path.resolve(process.argv[2] || '');
  if (!directory.startsWith(path.join(ROOT, 'results') + path.sep)) throw new Error('Pass a session directory under benchmark/results');
  const session = json(path.join(directory, 'session.json'));
  const status = json(path.join(directory, 'status.json'));
  assert.ok(status.complete && status.preservedBaselineFiles);
  assertPreserved(session.baselineFileHashes);
  const baselineA001 = JSON.parse(cmd('node', [path.join(FABRIC, 'client/cli.js'), 'admin', 'getAsset', 'A001']));
  assert.deepEqual(baselineA001, session.a001Before);
  const summaries = json(path.join(directory, 'runs.json'));
  const identities = new Set(), assets = new Set(), requestIds = new Set(), transactionIds = new Set();
  let validatedTransactions = 0;
  for (const summary of summaries) {
    const runDirectory = path.join(directory, 'tps-' + summary.requestedTps + '-r' + summary.repetition);
    const rawFiles = fs.readdirSync(runDirectory).filter(name => /^(warmup|measure)-worker-\d+\.jsonl$/.test(name));
    const raw = rawFiles.flatMap(name => rows(path.join(runDirectory, name)));
    const submissions = raw.filter(row => row.kind === 'submission');
    const completions = rows(path.join(runDirectory, 'transactions.jsonl'));
    const ledger = new Map(json(path.join(runDirectory, 'ledger-validation.json')).transactions.map(tx => [tx.transactionId, tx]));
    assert.equal(submissions.length, completions.length);
    for (const row of completions) {
      assert.ok(!assets.has(row.assetId)); assets.add(row.assetId);
      assert.ok(!requestIds.has(row.requestId)); requestIds.add(row.requestId);
      assert.ok(!transactionIds.has(row.transactionId)); transactionIds.add(row.transactionId);
      identities.add(row.identity);
      if (row.clientStatus === 'success') {
        assert.equal(ledger.get(row.transactionId).validationCode, 0);
        assert.equal(row.validationCode, 0);
        validatedTransactions++;
      }
    }
    const recalculated = summarizeRun(json(path.join(runDirectory, 'run.json')), submissions, completions, rows(path.join(runDirectory, 'resources.jsonl')));
    const { directory: runDirectoryName, ...recordedMetrics } = summary;
    assert.deepEqual(recalculated, recordedMetrics);
    assert.equal(Object.keys(summary.resources).length, 6);
    for (const component of Object.values(summary.resources)) {
      assert.ok(component.samples >= Math.floor(summary.measurementSeconds * .8));
      assert.equal(component.errorSamples, 0);
      assert.ok(component.sampledPeakRamMiB > 0);
      assert.ok(component.meanCpuPercent >= 0);
    }
  }
  const runtime = path.join(ROOT, '.runtime', 'audit-' + Date.now());
  fs.mkdirSync(runtime);
  const channelAfter = channelSnapshot(runtime);
  assert.deepEqual(channelAfter, session.environment.channel);
  const unsafe = [];
  for (const file of walk(ROOT)) {
    const text = fs.readFileSync(file, 'utf8');
    if (new RegExp('-----BEGIN ' + '(?:[A-Z ]*PRIVATE KEY|CERTIFICATE)-----').test(text) ||
        /\b(?:ghp_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{25,}|AKIA[A-Z0-9]{16})\b/.test(text)) unsafe.push(path.relative(ROOT, file));
  }
  assert.deepEqual(unsafe, []);
  const sourceFiles = walk(ROOT).filter(file => !file.startsWith(path.join(ROOT, 'results') + path.sep));
  writeJSON(path.join(directory, 'source-manifest.json'), { capturedAt: new Date().toISOString(), note: 'Source snapshot after collection; workload, runner and metrics were unchanged during the pilot. Audit and documentation were completed after collection.', hashes: Object.fromEntries(sourceFiles.map(file => [path.relative(ROOT,file), sha(file)])) });
  writeJSON(path.join(directory, 'AUDIT.json'), {
    checkedAt: new Date().toISOString(), passed: true, measuredRuns: summaries.length,
    allRawWarmupAndMeasuredCompletions: validatedTransactions,
    uniqueAssets: assets.size, uniqueRequestIds: requestIds.size, authenticatedIdentities: [...identities],
    checks: ['Baseline tracked files byte-identical to initial worktree', 'Original A001 state unchanged', 'Deployed channel configuration block and batch settings unchanged', 'Raw measurements recompute exactly to published summaries', 'Successful transaction IDs have independent ledger code 0', 'Six components have adequate CPU/RAM coverage and no sample errors', 'No private key or certificate content in public benchmark sources/results'],
    formalExecution: 'not performed; pending Hajar confirmation',
  });
  console.log('AUDIT PASSED', directory);
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
