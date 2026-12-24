'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { ROOT, FABRIC, COMPONENTS, json, writeJSON, sha, cmd, guard, inventory, assertPreserved, channelSnapshot, rows, validateFormal } = require('../lib/common.cjs');
const { prepare, networkConfig } = require('../lib/prepare.cjs');
const { startSampler } = require('../lib/resources.cjs');
const { verifyLedger } = require('../lib/ledger.cjs');
const { summarizeRun, csv } = require('../lib/metrics.cjs');

async function main() {
  const mode = process.argv[2] || 'pilot';
  if (!['pilot', 'formal', 'smoke'].includes(mode)) throw new Error('Usage: run.cjs pilot|formal|smoke [--approval file]');
  guard();
  const protocol = json(path.join(ROOT, 'protocol.json'));
  const approvalIndex = process.argv.indexOf('--approval');
  const approval = approvalIndex >= 0 ? json(path.resolve(process.argv[approvalIndex + 1])) : null;
  validateFormal(mode, approval, protocol);
  const settings = mode === 'smoke' ? { durationSeconds: 3, warmupSeconds: 2, repetitions: 1, cooldownSeconds: 0 } : protocol[mode];
  const grid = mode === 'smoke' ? [1] : protocol.requestedTps;
  const sessionId = mode + '-' + new Date().toISOString().replace(/[^0-9TZ]/g, '') + '-' + crypto.randomBytes(3).toString('hex');
  const outputRoot = path.join(ROOT, 'results', sessionId);
  const runtimeRoot = path.join(ROOT, '.runtime', sessionId);
  fs.mkdirSync(outputRoot, { recursive: true });
  fs.mkdirSync(runtimeRoot, { recursive: true });
  const lockFile = path.join(ROOT, '.runtime/benchmark.lock');
  const lock = fs.openSync(lockFile, 'wx');
  fs.writeSync(lock, JSON.stringify({ pid: process.pid, sessionId }) + '\n');
  const baseline = inventory();
  const originalA001 = JSON.parse(cmd('node', [path.join(FABRIC, 'client/cli.js'), 'admin', 'getAsset', 'A001']));
  const hashes = ['network/configtx.yaml', 'network/compose.yaml', 'chaincode/lib/asset-lending.js', 'versions.env'].map(file => [file, sha(path.join(FABRIC, file))]);
  let complete = false;
  const completedRuns = [];
  try {
    const channel = channelSnapshot(runtimeRoot);
    const containers = COMPONENTS.map(name => JSON.parse(cmd('docker', ['inspect', name]))[0]).map(item => ({
      name: item.Name.slice(1), id: item.Id, image: item.Config.Image, imageId: item.Image, startedAt: item.State.StartedAt,
      cpuLimitNanoCpus: item.HostConfig.NanoCpus, cpuSet: item.HostConfig.CpusetCpus, memoryLimit: item.HostConfig.Memory,
    }));
    const environment = {
      recordedAt: new Date().toISOString(), branch: cmd('git', ['branch', '--show-current']).trim(), head: cmd('git', ['rev-parse', 'HEAD']).trim(),
      initialStatus: cmd('git', ['status', '--short']), node: process.version, npm: cmd('node', [path.join(ROOT, '.runtime/npm/node_modules/npm/bin/npm-cli.js'), '--version']).trim(),
      platform: os.platform(), release: os.release(), architecture: os.arch(), logicalCpus: os.cpus().length, cpuModels: [...new Set(os.cpus().map(cpu => cpu.model))],
      availableParallelism: os.availableParallelism(), totalMemoryBytes: os.totalmem(), freeMemoryBytes: os.freemem(), osRelease: fs.readFileSync('/etc/os-release', 'utf8'),
      docker: cmd('docker', ['version', '--format', '{{json .}}']), compose: cmd('docker', ['compose', 'version']).trim(),
      packages: Object.fromEntries(['@hyperledger/caliper-cli','@hyperledger/caliper-core','@hyperledger/caliper-fabric','@hyperledger/fabric-gateway','@grpc/grpc-js','vega'].map(name => [name, require(path.join(ROOT, 'node_modules', name, 'package.json')).version])),
      baselineHashes: Object.fromEntries(hashes), packageLockSha256: sha(path.join(ROOT, 'package-lock.json')), channel, containers,
      resourceSamplingMilliseconds: protocol.resourceSampleMilliseconds,
      clientPlacement: 'Caliper manager and 2 workers share the WSL host with all Fabric containers; no CPU pinning or isolation added.',
    };
    writeJSON(path.join(outputRoot, 'session.json'), { sessionId, mode, protocol, approval, environment, baselineFileHashes: baseline, a001Before: originalA001 });
    console.log('SESSION', outputRoot);
    for (const requestedTps of grid) {
      for (let repetition = 1; repetition <= settings.repetitions; repetition++) {
        const run = { id: sessionId + '-tps' + requestedTps + '-r' + repetition, requestedTps, repetition, durationSeconds: settings.durationSeconds, warmupSeconds: settings.warmupSeconds };
        const output = path.join(outputRoot, 'tps-' + requestedTps + '-r' + repetition);
        const runtime = path.join(runtimeRoot, 'tps-' + requestedTps + '-r' + repetition);
        fs.mkdirSync(output); fs.mkdirSync(runtime);
        writeJSON(path.join(output, 'run.json'), run);
        console.log('PREPARE', run.id);
        const prepared = await prepare(run, protocol, output, runtime);
        const networkFile = path.join(runtime, 'network.json');
        const benchmarkFile = path.join(runtime, 'benchmark.json');
        writeJSON(networkFile, networkConfig());
        const rounds = ['warmup', 'measure'].map(phase => ({
          label: phase, txDuration: phase === 'warmup' ? run.warmupSeconds : run.durationSeconds,
          rateControl: { type: 'fixed-rate', opts: { tps: requestedTps } },
          workload: { module: path.join(ROOT, 'workloads/borrow.cjs'), arguments: { phase, dataset: prepared.datasets[phase], outputDir: output } },
        }));
        const benchmark = { test: { name: 'Fabric V1 borrowAsset ' + run.id, description: 'Distinct assets; authenticated borrowers; unchanged 1s BatchTimeout; no ZKP.', workers: { type: 'local', number: protocol.workers }, rounds } };
        writeJSON(benchmarkFile, benchmark);
        writeJSON(path.join(output, 'caliper-benchmark.json'), benchmark);
        const log = fs.openSync(path.join(output, 'caliper.log'), 'wx');
        const args = [path.join(ROOT, 'node_modules/@hyperledger/caliper-cli/caliper.js'), 'launch', 'manager',
          '--caliper-workspace', ROOT, '--caliper-networkconfig', networkFile, '--caliper-benchconfig', benchmarkFile,
          '--caliper-flow-only-test', '--caliper-report-path', path.join(output, 'caliper.html'),
          '--caliper-fabric-timeout-invokeorquery', '60'];
        const child = spawn(process.execPath, args, { cwd: runtime, env: { ...process.env, CALIPER_FABRIC_GATEWAY_ENABLED: 'true' }, stdio: ['ignore', log, log] });
        const exit = once(child, 'exit');
        const sampler = startSampler(path.join(output, 'resources.jsonl'), child.pid, protocol.resourceSampleMilliseconds);
        let code;
        try { [code] = await exit; } finally { await sampler.stop(); fs.closeSync(log); }
        const raw = fs.readdirSync(output).filter(name => /^(warmup|measure)-worker-\d+\.jsonl$/.test(name)).flatMap(name => rows(path.join(output, name)));
        if (code !== 0) throw new Error('Caliper exited ' + code + '; raw evidence retained in ' + output);
        const submissions = raw.filter(row => row.kind === 'submission');
        const completions = await verifyLedger(prepared.firstBlockToAudit, raw.filter(row => row.kind === 'completion'), output);
        const resources = rows(path.join(output, 'resources.jsonl'));
        const summary = summarizeRun(run, submissions, completions, resources);
        writeJSON(path.join(output, 'summary.json'), summary);
        fs.writeFileSync(path.join(output, 'transactions.csv'), csv(completions, ['phase','worker','identity','assetId','requestId','transactionId','startMs','finishMs','latencyMs','clientStatus','verified','blockNumber','validationCode','error']), { flag: 'wx' });
        completedRuns.push({ directory: path.basename(output), ...summary });
        console.log('RESULT', JSON.stringify({ requestedTps, submitted: summary.submitted, valid: summary.confirmedValid, submittedTps: summary.submittedTps, validTps: summary.confirmedValidTps, meanMs: summary.meanCommitLatencyMs, p95Ms: summary.p95CommitLatencyMs, successRate: summary.successRate }));
        assertPreserved(baseline);
        if (summary.successRate < 0.98 || summary.submittedTps < requestedTps * 0.9) {
          console.log('STOP: lower load missed the pilot health threshold; higher loads are deferred.');
          break;
        }
        if (settings.cooldownSeconds) await new Promise(resolve => setTimeout(resolve, settings.cooldownSeconds * 1000));
      }
      if (completedRuns.at(-1)?.successRate < 0.98 || completedRuns.at(-1)?.submittedTps < requestedTps * 0.9) break;
    }
    const a001After = JSON.parse(cmd('node', [path.join(FABRIC, 'client/cli.js'), 'admin', 'getAsset', 'A001']));
    if (JSON.stringify(a001After) !== JSON.stringify(originalA001)) throw new Error('A001 baseline demo state changed');
    assertPreserved(baseline);
    writeJSON(path.join(outputRoot, 'runs.json'), completedRuns);
    const { summarizeSession } = require('./summarize.cjs');
    await summarizeSession(outputRoot);
    complete = true;
  } finally {
    const preserved = (() => { try { assertPreserved(baseline); return true; } catch { return false; } })();
    writeJSON(path.join(outputRoot, 'status.json'), { completedAt: new Date().toISOString(), complete, preservedBaselineFiles: preserved, completedRunDirectories: completedRuns.map(run => run.directory), formalPending: mode !== 'formal' });
    fs.closeSync(lock);
    fs.unlinkSync(lockFile);
  }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
