'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, json, writeJSON } = require('../lib/common.cjs');
const { csv } = require('../lib/metrics.cjs');
async function chart(file, title, data, yTitle) {
  const vega = await import('vega');
  const spec = {
    $schema: 'https://vega.github.io/schema/vega/v6.json',
    description: title, width: 720, height: 330, padding: { left: 85, right: 190, top: 45, bottom: 50 },
    title: { text: title, anchor: 'start', fontSize: 16 },
    data: [{ name: 'table', values: data.filter(row => row.value !== null) }],
    scales: [
      { name: 'x', type: 'linear', domain: { data: 'table', field: 'requestedTps' }, range: 'width', zero: true, nice: true },
      { name: 'y', type: 'linear', domain: { data: 'table', field: 'value' }, range: 'height', zero: true, nice: true },
      { name: 'color', type: 'ordinal', domain: { data: 'table', field: 'series' }, range: { scheme: 'category10' } },
    ],
    axes: [
      { orient: 'bottom', scale: 'x', title: 'Requested load (TPS)', grid: false },
      { orient: 'left', scale: 'y', title: yTitle, grid: true },
    ],
    legends: [{ stroke: 'color', title: 'Series', orient: 'right', labelLimit: 180 }],
    marks: [{
      type: 'group', from: { facet: { name: 'series', data: 'table', groupby: 'series' } },
      marks: [
        { type: 'line', from: { data: 'series' }, sort: { field: 'requestedTps' }, encode: { enter: { x: { scale: 'x', field: 'requestedTps' }, y: { scale: 'y', field: 'value' }, stroke: { scale: 'color', field: 'series' }, strokeWidth: { value: 2 } } } },
        { type: 'symbol', from: { data: 'series' }, encode: { enter: { x: { scale: 'x', field: 'requestedTps' }, y: { scale: 'y', field: 'value' }, fill: { scale: 'color', field: 'series' }, size: { value: 50 } } } },
      ],
    }],
  };
  const svg = await new vega.View(vega.parse(spec), { renderer: 'none' }).toSVG();
  fs.writeFileSync(file, svg, { flag: 'wx' });
}
async function summarizeSession(directory) {
  const session = json(path.join(directory, 'session.json'));
  const runs = json(path.join(directory, 'runs.json'));
  const summaryColumns = ['runId','requestedTps','repetition','measurementSeconds','warmupSeconds','scheduledRequests','submitted','confirmedValid','failedOrUnconfirmed','clientFailures','boundaryExtraSubmissions','submittedTps','confirmedValidTps','confirmedWithinWindowTps','drainAdjustedValidTps','successRate','meanCommitLatencyMs','p95CommitLatencyMs','drainSeconds'];
  fs.writeFileSync(path.join(directory, 'summary.csv'), csv(runs, summaryColumns), { flag: 'wx' });
  const resourceRows = runs.flatMap(run => Object.entries(run.resources).map(([component, value]) => ({ requestedTps: run.requestedTps, repetition: run.repetition, component, ...value })));
  fs.writeFileSync(path.join(directory, 'resources-summary.csv'), csv(resourceRows, ['requestedTps','repetition','component','samples','errorSamples','meanCpuPercent','peakCpuPercent','sampledPeakRamMiB','sampledPeakWorkingSetMiB']), { flag: 'wx' });
  const throughput = runs.flatMap(run => [
    { requestedTps: run.requestedTps, series: 'Requested', value: run.requestedTps },
    { requestedTps: run.requestedTps, series: 'Submitted cohort', value: run.submittedTps },
    { requestedTps: run.requestedTps, series: 'VALID cohort', value: run.confirmedValidTps },
    { requestedTps: run.requestedTps, series: 'VALID within window', value: run.confirmedWithinWindowTps },
    { requestedTps: run.requestedTps, series: 'Drain-adjusted VALID', value: run.drainAdjustedValidTps },
  ]);
  await chart(path.join(directory, 'throughput.svg'), 'Fabric V1 ' + session.mode + ': throughput', throughput, 'Transactions / second');
  await chart(path.join(directory, 'latency.svg'), 'Fabric V1 ' + session.mode + ': VALID commit latency', runs.flatMap(run => [
    { requestedTps: run.requestedTps, series: 'Mean', value: run.meanCommitLatencyMs },
    { requestedTps: run.requestedTps, series: 'p95', value: run.p95CommitLatencyMs },
  ]), 'Latency (milliseconds)');
  await chart(path.join(directory, 'cpu.svg'), 'Fabric V1 ' + session.mode + ': component CPU', resourceRows.map(row => ({ requestedTps: row.requestedTps, series: row.component.replace('g10-fabric-v1-', ''), value: row.meanCpuPercent })), 'Mean CPU % (one core = 100%)');
  await chart(path.join(directory, 'ram.svg'), 'Fabric V1 ' + session.mode + ': sampled peak RAM', resourceRows.map(row => ({ requestedTps: row.requestedTps, series: row.component.replace('g10-fabric-v1-', ''), value: row.sampledPeakRamMiB })), 'Sampled peak RAM (MiB)');
  const n = value => value === null ? 'unavailable' : value.toFixed(3);
  const lines = [
    '# Fabric V1 ' + session.mode + ' — actual measurements',
    '',
    'Session: ' + session.sessionId + '. Source commit: ' + session.environment.head + '.',
    '',
    'All results below come from real Caliper submissions and independent filtered-block validation. Original functional/demo reports were not overwritten.',
    '',
    '| Requested TPS | Submitted | VALID | Fail/unconfirmed | Submitted TPS | VALID cohort TPS | VALID in-window TPS | Mean latency ms | p95 latency ms | Success % |',
    '|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...runs.map(run => '| ' + [run.requestedTps,run.submitted,run.confirmedValid,run.failedOrUnconfirmed,n(run.submittedTps),n(run.confirmedValidTps),n(run.confirmedWithinWindowTps),n(run.meanCommitLatencyMs),n(run.p95CommitLatencyMs),n(run.successRate*100)].join(' | ') + ' |'),
    '',
    '| Requested TPS | Component | Mean CPU % | Peak CPU % | Sampled peak RAM MiB | Samples | Errors |',
    '|---:|---|---:|---:|---:|---:|---:|',
    ...resourceRows.map(row => '| ' + [row.requestedTps,row.component,n(row.meanCpuPercent),n(row.peakCpuPercent),n(row.sampledPeakRamMiB),row.samples,row.errorSamples].join(' | ') + ' |'),
    '',
    '![Throughput across load levels](throughput.svg)',
    '',
    '![Commit latency across load levels](latency.svg)',
    '',
    '![CPU across load levels](cpu.svg)',
    '',
    '![Sampled peak RAM across load levels](ram.svg)',
    '',
    '## Protocol and interpretation',
    '',
    'Each pilot load uses 10 seconds of excluded warm-up and a 30-second strict measurement window, one repetition, two Caliper workers. Formal runs remain pending Hajar confirmation of the common Ethereum/Fabric protocol (proposed: 60 seconds and three repetitions). Smoke runs, if present, are integration diagnostics and must not be interpreted as pilot results.',
    '',
    'Submitted TPS counts client invocation starts inside the fixed window. VALID cohort TPS divides independently validated commits for those submissions by the requested window, including confirmations during drain. VALID in-window TPS counts successful client commit-status observations before the window closes. Drain-adjusted throughput divides cohort VALID commits by elapsed time through the last cohort completion. These are intentionally distinct quantities.',
    '',
    'The window starts at the earliest measured-round invocation across workers; it ends exactly durationSeconds later. Caliper can issue an extra call at a duration boundary because its rate controller sleeps inside the duration loop. Such calls remain in raw files and ledger evidence but are excluded from the strict cohort, with boundaryExtraSubmissions reported. Setup, warm-up, post-run ledger reads and chart generation are excluded.',
    '',
    'Latency uses a monotonic client timer from before the Caliper request through confirmed commit-status response; it includes endorsement, ordering and commit notification. Only transactions with a successful client receipt AND independently confirmed ledger validation code 0 enter latency statistics. p95 uses nearest rank. There is no ZKP generation, proof submission or proof verification timing.',
    '',
    'BatchTimeout remains 1s; MaxMessageCount remains 10. Batching can lower latency as offered load increases. This pilot does not establish a saturation point or a maximum sustainable throughput. The load generator and all components share one WSL host; CPU values use one logical core = 100%. RAM peaks are maxima of approximately 1-second samples, not guaranteed instantaneous high-water marks; container RAM includes cache, with working-set estimates exported separately. Caliper client RAM sums process RSS and can double count shared pages.',
    '',
    'Every attempt writes a new timestamped directory; partial failures remain intact. Raw transaction submissions/completions, preparation receipts, filtered-block validation codes, resource samples, Caliper logs/HTML, run configurations, and environment metadata are retained. No historical functional/demo measurements were regenerated.',
    '',
  ];
  fs.writeFileSync(path.join(directory, 'RESULTS.md'), lines.join('\n'), { flag: 'wx' });
  const images = ['throughput','latency','cpu','ram'].map(name => fs.readFileSync(path.join(directory, name + '.svg'), 'utf8'));
  fs.writeFileSync(path.join(directory, 'charts.html'), '<!doctype html><html lang="en"><meta charset="utf-8"><title>Fabric V1 actual benchmark</title><body><h1>' + session.sessionId + '</h1><p>Actual ' + session.mode + ' measurements; no ZKP; no Ethereum performance data supplied.</p>' + images.join('<hr>') + '</body></html>', { flag: 'wx' });
  console.log('SUMMARY', path.join(directory, 'RESULTS.md'));
}
if (require.main === module) {
  const directory = process.argv[2];
  if (!directory) throw new Error('Provide an existing session directory; existing summary files will never be overwritten.');
  summarizeSession(path.resolve(directory)).catch(error => { console.error(error); process.exitCode = 1; });
}
module.exports = { summarizeSession };
