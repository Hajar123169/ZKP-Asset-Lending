'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const crypto = require('node:crypto');
const { FABRIC, writeJSON, limit, height } = require('./common.cjs');

async function prepare(run, protocol, output, runtime) {
  const { openClient, codeHash } = await import(pathToFileURL(path.join(FABRIC, 'client/gateway.js')));
  const receipts = fs.openSync(path.join(output, 'preparation.jsonl'), 'wx');
  const admin = await openClient('admin', { onRecord: receipt => fs.writeSync(receipts, JSON.stringify(receipt) + '\n') });
  const users = {}, identities = {};
  try {
    for (const name of ['hajar', 'imane']) {
      users[name] = await openClient(name);
      identities[name] = await users[name].identity();
      const expected = codeHash(name === 'hajar' ? 'DEMO-HAJAR' : 'DEMO-IMANE');
      if (await admin.evaluate('authorizationHash', identities[name]) !== expected) throw new Error('Existing authorization differs for ' + name + '; refusing to overwrite baseline authorization.');
    }
    if (await admin.evaluate('admin') !== await admin.identity()) throw new Error('Wrong authenticated application administrator');
    const requestBase = BigInt('0x' + crypto.createHash('sha256').update(run.id).digest('hex').slice(0, 48)) << 64n;
    let sequence = 0;
    const tasks = [], datasets = {};
    const phases = [['warmup', run.warmupSeconds], ['measure', run.durationSeconds]];
    for (const [phase, duration] of phases) {
      const perWorker = Math.ceil(run.requestedTps * duration / protocol.workers * protocol.assetSafetyFactor) + 4;
      const partitions = Array.from({ length: protocol.workers }, (_, worker) => Array.from({ length: perWorker }, () => {
        const i = sequence++;
        const identity = worker % 2 === 0 ? 'hajar' : 'imane';
        const assetId = 'BENCH-' + run.id + '-' + i;
        const item = { assetId, identity, code: identity === 'hajar' ? 'DEMO-HAJAR' : 'DEMO-IMANE', requestId: (requestBase + BigInt(i)).toString() };
        tasks.push(item);
        return item;
      }));
      const dataset = { runId: run.id, phase, perWorker, partitions };
      const file = path.join(runtime, phase + '-dataset.json');
      writeJSON(file, dataset);
      datasets[phase] = file;
    }
    const startedAt = new Date().toISOString();
    await limit(tasks, protocol.preparationConcurrency, async item => {
      const receipt = await admin.submit('addAsset', item.assetId, 'Benchmark asset');
      if (!receipt.successful || !receipt.result.available) throw new Error('Asset preparation did not commit an available asset');
    });
    for (const file of Object.values(datasets)) {
      const dataset = JSON.parse(fs.readFileSync(file));
      for (const partition of dataset.partitions) {
        for (const item of [partition[0], partition.at(-1)]) {
          if (!(await admin.evaluate('getAsset', item.assetId)).available) throw new Error('Prepared asset is unavailable');
        }
      }
    }
    const record = { startedAt, finishedAt: new Date().toISOString(), successfulAssets: tasks.length, preparationConcurrency: protocol.preparationConcurrency, identities, firstBlockToAudit: height(), datasets: Object.fromEntries(Object.entries(datasets).map(([phase, file]) => [phase, { file: path.basename(file), perWorker: JSON.parse(fs.readFileSync(file)).perWorker }])) };
    writeJSON(path.join(output, 'preparation.json'), record);
    return { datasets, firstBlockToAudit: record.firstBlockToAudit };
  } finally {
    admin.close();
    for (const user of Object.values(users)) user.close();
    fs.closeSync(receipts);
  }
}
function networkConfig() {
  const base = path.join(FABRIC, '.runtime/crypto/peerOrganizations/org1.g10.example.com');
  function only(directory) {
    const files = fs.readdirSync(directory);
    if (files.length !== 1) throw new Error('Expected one generated identity file');
    return path.join(directory, files[0]);
  }
  return {
    name: 'Fabric V1 baseline benchmark', version: '2.0.0',
    caliper: { blockchain: 'fabric', sutOptions: { mutualTls: false } },
    channels: [{ channelName: 'assetlending', contracts: [{ id: 'assetlending' }] }],
    organizations: [{
      mspid: 'Org1MSP',
      identities: { certificates: ['hajar', 'imane'].map((name, i) => {
        const msp = path.join(base, 'users/User' + (i + 1) + '@org1.g10.example.com/msp');
        return { name, clientPrivateKey: { path: only(path.join(msp, 'keystore')) }, clientSignedCert: { path: only(path.join(msp, 'signcerts')) } };
      }) },
      peers: [{
        endpoint: 'localhost:17051',
        tlsCACerts: { path: path.join(base, 'peers/peer0.org1.g10.example.com/tls/ca.crt') },
        grpcOptions: { 'ssl-target-name-override': 'peer0.org1.g10.example.com' },
      }],
    }],
  };
}
module.exports = { prepare, networkConfig };
