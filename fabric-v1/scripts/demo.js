import assert from 'node:assert/strict';
import { openClient, codeHash } from '../client/gateway.js';
import { saveReport, summarize } from '../client/report.js';

const records = [], steps = [], clients = {};
const startedAt = new Date().toISOString();
let completed = false;
const id = 'A001', codeH = 'DEMO-HAJAR', codeI = 'DEMO-IMANE';
function step(message) { console.log(message); steps.push(message); }
try {
  for (const profile of ['admin', 'hajar', 'imane']) {
    clients[profile] = await openClient(profile, { onRecord: (record) => records.push(record) });
  }
  const ids = Object.fromEntries(await Promise.all(Object.entries(clients).map(async ([name, client]) => [name, await client.identity()])));
  assert.equal(await clients.admin.evaluate('admin'), ids.admin);
  console.log('Fabric local | channel assetlending | Node Gateway | no ZKP');
  console.log('Fictitious codes are visible in transaction arguments.');
  let asset;
  try { asset = await clients.admin.evaluate('getAsset', id); }
  catch (error) {
    if (!/Actif inconnu/.test(error.message)) throw error;
    await clients.admin.submit('addAsset', id, 'Ordinateur portable');
    asset = await clients.admin.evaluate('getAsset', id);
  }
  assert.equal(asset.name, 'Ordinateur portable');
  // A repeated run returns the preceding fictitious loan using its actual borrower.
  if (!asset.available) {
    const borrower = ['hajar', 'imane'].find((name) => ids[name] === asset.borrower);
    assert.ok(borrower, 'A001 has an unexpected borrower; resolve that loan before the demo.');
    await clients[borrower].submit('returnAsset', id);
    console.log('Previous demo loan returned by', borrower);
  }
  await clients.admin.submit('setAuthorization', ids.hajar, codeHash(codeH));
  await clients.admin.submit('setAuthorization', ids.imane, codeHash(codeI));
  let requestId = 1n;
  while (await clients.admin.evaluate('usedRequests', ids.hajar, requestId.toString()) ||
         await clients.admin.evaluate('usedRequests', ids.imane, requestId.toString())) requestId++;
  const request = requestId.toString();
  console.log('Request number for this run:', request);
  assert.equal((await clients.admin.evaluate('getAsset', id)).available, true);
  step('1. A001 | Ordinateur portable | Disponible');

  const loan = await clients.hajar.submit('borrowAsset', id, codeH, request);
  assert.equal((await clients.admin.evaluate('getAsset', id)).borrower, ids.hajar);
  step('2. Pret accepte pour Hajar | A001 emprunte');
  console.log('   VALID transaction:', loan.transactionId, '| block:', loan.blockNumber, '| confirmation ms:', loan.confirmationMs.toFixed(3));
  await assert.rejects(clients.imane.submit('borrowAsset', id, codeI, request), /Actif deja emprunte/);
  step('3. Demande d Imane refusee | A001 deja emprunte');

  const returned = await clients.hajar.submit('returnAsset', id);
  assert.equal((await clients.admin.evaluate('getAsset', id)).available, true);
  step('4. Retour par Hajar | A001 disponible');
  console.log('   VALID transaction:', returned.transactionId, '| block:', returned.blockNumber, '| confirmation ms:', returned.confirmationMs.toFixed(3));
  await assert.rejects(clients.hajar.submit('borrowAsset', id, codeH, request), /Demande deja utilisee/);
  step('5. Ancienne demande de Hajar refusee | numero deja utilise');
  const next = await clients.imane.submit('borrowAsset', id, codeI, request);
  assert.equal((await clients.admin.evaluate('getAsset', id)).borrower, ids.imane);
  step('6. Pret accepte pour Imane | A001 emprunte');
  console.log('   VALID transaction:', next.transactionId, '| block:', next.blockNumber, '| confirmation ms:', next.confirmationMs.toFixed(3));
  completed = true;
  console.log('Demonstration V1 terminee.');
} finally {
  for (const client of Object.values(clients)) client.close();
  console.log('Actual demo report:', saveReport('demo', {
    startedAt, completed, steps, confirmationTimes: summarize(records), transactions: records,
  }));
}
