'use strict';
function quantile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
}
function mean(values) { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null; }
function summarizeRun(run, submissions, completions, samples) {
  const measuredSubmissions = submissions.filter(row => row.phase === 'measure');
  if (!measuredSubmissions.length) throw new Error('No measured submissions were recorded');
  const startMs = Math.min(...measuredSubmissions.map(row => row.startMs));
  const endMs = startMs + run.durationSeconds * 1000;
  const cohort = measuredSubmissions.filter(row => row.startMs < endMs);
  const keys = new Set(cohort.map(row => row.assetId));
  const measured = completions.filter(row => row.phase === 'measure' && keys.has(row.assetId));
  if (measured.length !== cohort.length) throw new Error('Submission/completion accounting mismatch');
  if (new Set(measured.map(row => row.assetId)).size !== measured.length) throw new Error('Duplicate measured assets');
  if (new Set(measured.map(row => row.requestId)).size !== measured.length) throw new Error('Duplicate measured requests');
  const valid = measured.filter(row => row.validationCode === 0);
  const observedValid = valid.filter(row => row.clientStatus === 'success');
  const lastFinishMs = Math.max(...measured.map(row => row.finishMs));
  const resources = {};
  const selectedSamples = samples.filter(sample => sample.sampleMs >= startMs && sample.sampleMs < endMs);
  for (const component of [...new Set(samples.map(sample => sample.component))]) {
    const values = selectedSamples.filter(sample => sample.component === component && !sample.error);
    const cpu = values.filter(sample => sample.cpuPercent !== null);
    const weight = cpu.reduce((sum, sample) => sum + sample.sampleIntervalMs, 0);
    resources[component] = {
      samples: values.length, errorSamples: selectedSamples.filter(sample => sample.component === component && sample.error).length,
      meanCpuPercent: weight ? cpu.reduce((sum, sample) => sum + sample.cpuPercent * sample.sampleIntervalMs, 0) / weight : null,
      peakCpuPercent: cpu.length ? Math.max(...cpu.map(sample => sample.cpuPercent)) : null,
      sampledPeakRamMiB: values.length ? Math.max(...values.map(sample => sample.memoryBytes)) / 1024 / 1024 : null,
      sampledPeakWorkingSetMiB: values.some(sample => sample.workingSetBytes !== undefined) ? Math.max(...values.map(sample => sample.workingSetBytes || 0)) / 1024 / 1024 : null,
    };
  }
  return {
    runId: run.id, requestedTps: run.requestedTps, repetition: run.repetition,
    measurementSeconds: run.durationSeconds, warmupSeconds: run.warmupSeconds,
    windowStartMs: startMs, windowEndMs: endMs,
    scheduledRequests: run.requestedTps * run.durationSeconds,
    submitted: cohort.length, allCaliperMeasuredRoundSubmissions: measuredSubmissions.length,
    boundaryExtraSubmissions: measuredSubmissions.length - cohort.length,
    confirmedValid: valid.length, ordered: measured.filter(row => row.validationCode !== null).length,
    failedOrUnconfirmed: measured.length - valid.length,
    clientFailures: measured.filter(row => row.clientStatus !== 'success').length,
    submittedTps: cohort.length / run.durationSeconds,
    confirmedValidTps: valid.length / run.durationSeconds,
    confirmedWithinWindowTps: observedValid.filter(row => row.finishMs < endMs).length / run.durationSeconds,
    drainAdjustedValidTps: valid.length / ((lastFinishMs - startMs) / 1000),
    drainSeconds: Math.max(0, (lastFinishMs - endMs) / 1000),
    successRate: valid.length / cohort.length,
    latencySamples: observedValid.length,
    meanCommitLatencyMs: mean(observedValid.map(row => row.latencyMs)),
    p95CommitLatencyMs: quantile(observedValid.map(row => row.latencyMs), 0.95),
    maxCommitLatencyMs: observedValid.length ? Math.max(...observedValid.map(row => row.latencyMs)) : null,
    resources,
  };
}
function csv(rows, columns) {
  const cell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  return [columns.map(cell).join(','), ...rows.map(row => columns.map(column => cell(row[column])).join(','))].join('\n') + '\n';
}
module.exports = { mean, quantile, summarizeRun, csv };
