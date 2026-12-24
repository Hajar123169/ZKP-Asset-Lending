'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const FABRIC = path.resolve(ROOT, '..');
const REPO = path.resolve(FABRIC, '..');
const COMPONENTS = ['orderer', 'peer1', 'peer2', 'chaincode1', 'chaincode2'].map(name => 'g10-fabric-v1-' + name);
function json(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
}
function sha(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function cmd(command, args = [], options = {}) {
  return execFileSync(command, args, { cwd: REPO, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...options });
}
function guard() {
  if (cmd('git', ['branch', '--show-current']).trim() !== 'feature/pret-fabric-v1') throw new Error('Requires feature/pret-fabric-v1');
}
function inventory() {
  const files = cmd('git', ['ls-files', '-z']).split('\0').filter(Boolean);
  return Object.fromEntries(files.filter(file => !file.startsWith('fabric-v1/benchmark/')).map(file => [file, sha(path.join(REPO, file))]));
}
function assertPreserved(expected) {
  for (const [file, digest] of Object.entries(expected)) {
    if (sha(path.join(REPO, file)) !== digest) throw new Error('Baseline file changed: ' + file);
  }
}
function peer(command, args = []) {
  return cmd('bash', ['-c', 'source "$1/scripts/common.sh"; use_org 1; orderer_args; shift; "$@"', 'benchmark', FABRIC, ...command, ...args]);
}
function height() {
  const out = peer(['peer', 'channel', 'getinfo', '-c', 'assetlending']);
  return JSON.parse(out.match(/Blockchain info: (\{.*\})/)[1]).height;
}
function channelSnapshot(runtime) {
  const block = path.join(runtime, 'channel-config.block');
  peer(['peer', 'channel', 'fetch', 'config', block, '-c', 'assetlending', '-o', 'localhost:17050', '--ordererTLSHostnameOverride', 'orderer.g10.example.com', '--tls', '--cafile', path.join(FABRIC, '.runtime/crypto/ordererOrganizations/g10.example.com/orderers/orderer.g10.example.com/tls/ca.crt')]);
  const decodedFile = path.join(runtime, 'channel-config.json');
  cmd(path.join(FABRIC, '.tools/bin/configtxlator'), ['proto_decode', '--input', block, '--type', 'common.Block', '--output', decodedFile]);
  const decoded = json(decodedFile);
  const group = decoded.data.data[0].payload.data.config.channel_group;
  const orderer = group.groups.Orderer.values;
  const actual = {
    blockHash: sha(block), batchTimeout: orderer.BatchTimeout.value.timeout,
    batchSize: orderer.BatchSize.value, consensus: orderer.ConsensusType.value.type,
    channelCapabilities: group.values.Capabilities.value.capabilities,
    applicationCapabilities: group.groups.Application.values.Capabilities.value.capabilities,
  };
  if (actual.batchTimeout !== '1s') throw new Error('Deployed BatchTimeout is not baseline 1s');
  if (Number(actual.batchSize.max_message_count) !== 10) throw new Error('Deployed MaxMessageCount is not baseline 10');
  return actual;
}
function rows(file) { return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : []; }
async function limit(items, concurrency, fn) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    for (;;) { const current = index++; if (current >= items.length) return; await fn(items[current], current); }
  }));
}
function validateFormal(mode, approval, protocol) {
  if (mode !== 'formal') return;
  if (!approval || approval.confirmedBy !== 'Hajar' || !approval.confirmedAt || !approval.sharedProtocolId) throw new Error('Formal benchmark pending Hajar confirmation of a shared protocol.');
  if (JSON.stringify(approval.requestedTps) !== JSON.stringify(protocol.requestedTps) ||
      approval.durationSeconds !== 60 || approval.repetitions !== 3 ||
      approval.warmupSeconds !== protocol.formal.warmupSeconds) throw new Error('Approved shared protocol differs from requested formal protocol.');
}
module.exports = { ROOT, FABRIC, REPO, COMPONENTS, json, writeJSON, sha, cmd, guard, inventory, assertPreserved, peer, height, channelSnapshot, rows, limit, validateFormal };
