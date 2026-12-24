'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarizeRun, quantile, csv } = require('../lib/metrics.cjs');
const { validateFormal } = require('../lib/common.cjs');
test('strict window excludes warm-up and boundary calls, and distinguishes draining commits', () => {
  const run = { id: 'synthetic-unit-test', requestedTps: 2, repetition: 1, durationSeconds: 2, warmupSeconds: 1 };
  const submissions = [
    { phase: 'warmup', assetId: 'warm', startMs: 1 },
    { phase: 'measure', assetId: 'a', startMs: 1000 },
    { phase: 'measure', assetId: 'b', startMs: 1500 },
    { phase: 'measure', assetId: 'c', startMs: 2999 },
    { phase: 'measure', assetId: 'boundary', startMs: 3000 },
  ];
  const completions = [
    { phase: 'measure', assetId: 'a', requestId: '1', startMs: 1000, finishMs: 1100, clientStatus: 'success', validationCode: 0, latencyMs: 100 },
    { phase: 'measure', assetId: 'b', requestId: '2', startMs: 1500, finishMs: 3200, clientStatus: 'success', validationCode: 0, latencyMs: 1700 },
    { phase: 'measure', assetId: 'c', requestId: '3', startMs: 2999, finishMs: 3000, clientStatus: 'failed', validationCode: 11, latencyMs: 1 },
  ];
  const samples = [
    { component: 'peer', sampleMs: 1000, cpuPercent: 10, sampleIntervalMs: 1000, memoryBytes: 10 * 1024 ** 2 },
    { component: 'peer', sampleMs: 2000, cpuPercent: 30, sampleIntervalMs: 1000, memoryBytes: 20 * 1024 ** 2 },
    { component: 'peer', sampleMs: 3000, cpuPercent: 100, sampleIntervalMs: 1000, memoryBytes: 100 * 1024 ** 2 },
  ];
  const result = summarizeRun(run, submissions, completions, samples);
  assert.equal(result.submitted, 3);
  assert.equal(result.boundaryExtraSubmissions, 1);
  assert.equal(result.confirmedValid, 2);
  assert.equal(result.failedOrUnconfirmed, 1);
  assert.equal(result.submittedTps, 1.5);
  assert.equal(result.confirmedValidTps, 1);
  assert.equal(result.confirmedWithinWindowTps, 0.5);
  assert.equal(result.meanCommitLatencyMs, 900);
  assert.equal(result.p95CommitLatencyMs, 1700);
  assert.equal(result.drainSeconds, 0.2);
  assert.equal(result.resources.peer.meanCpuPercent, 20);
  assert.equal(result.resources.peer.sampledPeakRamMiB, 20);
  assert.throws(() => summarizeRun(run, submissions, completions.slice(0, 2), samples), /accounting mismatch/);
});
test('nearest-rank p95 and CSV preserve transaction and uint256 strings', () => {
  assert.equal(quantile(Array.from({ length: 100 }, (_, i) => i + 1), .95), 95);
  assert.equal(quantile([], .95), null);
  assert.equal(csv([{ id: '9007199254740993123456789', error: 'one,"two"' }], ['id','error']), '"id","error"\n"9007199254740993123456789","one,""two"""\n');
});
test('formal runs require explicit Hajar confirmation and the matching common protocol', () => {
  const protocol = { requestedTps: [1,5,10,25,50], formal: { warmupSeconds: 10 } };
  assert.throws(() => validateFormal('formal', null, protocol), /pending Hajar/);
  const approved = { confirmedBy: 'Hajar', confirmedAt: '2026-12-24', sharedProtocolId: 'unit-test-only', requestedTps: protocol.requestedTps, durationSeconds: 60, repetitions: 3, warmupSeconds: 10 };
  assert.doesNotThrow(() => validateFormal('formal', approved, protocol));
  assert.throws(() => validateFormal('formal', { ...approved, durationSeconds: 30 }, protocol), /differs/);
  assert.doesNotThrow(() => validateFormal('pilot', null, protocol));
});
