'use strict';
const http = require('node:http');
const fs = require('node:fs');
const { cmd, COMPONENTS } = require('./common.cjs');
function dockerGet(url) {
  return new Promise((resolve, reject) => {
    const request = http.get({ socketPath: '/var/run/docker.sock', path: url }, response => {
      let data = '';
      response.on('data', chunk => { data += chunk; });
      response.on('end', () => {
        if (response.statusCode !== 200) return reject(new Error('Docker HTTP ' + response.statusCode + ': ' + data.slice(0, 200)));
        try { resolve(JSON.parse(data)); } catch (error) { reject(error); }
      });
    });
    request.setTimeout(4000, () => request.destroy(new Error('Docker stats timeout')));
    request.on('error', reject);
  });
}
function processes(rootPid) {
  const all = [];
  for (const name of fs.readdirSync('/proc').filter(name => /^\d+$/.test(name))) {
    try {
      const stat = fs.readFileSync('/proc/' + name + '/stat', 'utf8');
      const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      all.push({ pid: Number(name), parent: Number(fields[1]), ticks: Number(fields[11]) + Number(fields[12]), pages: Number(fields[21]) });
    } catch { /* A short-lived process can disappear between readdir and read. */ }
  }
  const selected = new Set([rootPid]);
  for (;;) {
    const size = selected.size;
    for (const item of all) if (selected.has(item.parent)) selected.add(item.pid);
    if (size === selected.size) break;
  }
  return all.filter(item => selected.has(item.pid));
}
function startSampler(file, managerPid, milliseconds = 1000) {
  const fd = fs.openSync(file, 'wx');
  const prior = new Map();
  const ticksPerSecond = Number(cmd('getconf', ['CLK_TCK']).trim());
  const pageSize = Number(cmd('getconf', ['PAGESIZE']).trim());
  let busy = false, pending = Promise.resolve(), stopped = false, priorProcess, processTime;
  const emit = row => fs.writeSync(fd, JSON.stringify(row) + '\n');
  async function sample() {
    if (busy || stopped) return;
    busy = true;
    try {
      await Promise.all(COMPONENTS.map(async component => {
        try {
          const data = await dockerGet('/containers/' + component + '/stats?stream=false&one-shot=true');
          const sampleMs = Date.parse(data.read) || Date.now();
          const previous = prior.get(component);
          const totalCpuNs = Number(data.cpu_stats.cpu_usage.total_usage);
          const systemCpuNs = Number(data.cpu_stats.system_cpu_usage);
          const onlineCpus = data.cpu_stats.online_cpus || data.cpu_stats.cpu_usage.percpu_usage?.length || 1;
          const inactiveFile = Number(data.memory_stats.stats?.inactive_file ?? data.memory_stats.stats?.total_inactive_file ?? 0);
          const memoryBytes = Number(data.memory_stats.usage);
          const systemDelta = previous ? systemCpuNs - previous.systemCpuNs : 0;
          emit({
            component, sampleMs, totalCpuNs, systemCpuNs, onlineCpus,
            cpuPercent: previous && systemDelta > 0 ? (totalCpuNs - previous.totalCpuNs) / systemDelta * onlineCpus * 100 : null,
            sampleIntervalMs: previous ? sampleMs - previous.sampleMs : null,
            memoryBytes, workingSetBytes: Math.max(0, memoryBytes - inactiveFile),
            memoryLimitBytes: Number(data.memory_stats.limit),
          });
          prior.set(component, { totalCpuNs, systemCpuNs, sampleMs });
        } catch (error) { emit({ component, sampleMs: Date.now(), error: error.message }); }
      }));
      const sampleMs = Date.now();
      const current = processes(managerPid);
      const currentMap = new Map(current.map(item => [item.pid, item.ticks]));
      let deltaTicks = 0;
      if (priorProcess) for (const [pid, ticks] of currentMap) if (priorProcess.has(pid)) deltaTicks += Math.max(0, ticks - priorProcess.get(pid));
      emit({
        component: 'caliper-client', sampleMs, pids: current.map(item => item.pid),
        cpuPercent: priorProcess && sampleMs > processTime ? deltaTicks / ticksPerSecond / ((sampleMs - processTime) / 1000) * 100 : null,
        sampleIntervalMs: priorProcess ? sampleMs - processTime : null,
        memoryBytes: current.reduce((sum, item) => sum + item.pages * pageSize, 0), memoryMetric: 'sum of manager and worker RSS; shared pages may be counted more than once',
      });
      priorProcess = currentMap; processTime = sampleMs;
    } finally { busy = false; }
  }
  pending = sample();
  const timer = setInterval(() => { if (!busy) pending = sample(); }, milliseconds);
  return {
    async stop() { clearInterval(timer); await pending; await sample(); stopped = true; fs.closeSync(fd); },
  };
}
module.exports = { dockerGet, startSampler };
