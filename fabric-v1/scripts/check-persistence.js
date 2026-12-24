import assert from 'node:assert/strict';
import { openClient, codeHash } from '../client/gateway.js';
import { saveReport } from '../client/report.js';
const clients = {};
try {
  for (const name of ['admin', 'hajar', 'imane', 'org2user']) clients[name] = await openClient(name);
  const ids = Object.fromEntries(await Promise.all(Object.entries(clients).map(async ([name, client]) => [name, await client.identity()])));
  const admin = await clients.admin.evaluate('admin');
  const org1Asset = await clients.admin.evaluate('getAsset', 'A001');
  const org2Asset = await clients.org2user.evaluate('getAsset', 'A001');
  assert.equal(admin, ids.admin);
  assert.deepEqual(org1Asset, { name: 'Ordinateur portable', available: false, borrower: ids.imane });
  assert.deepEqual(org2Asset, org1Asset);
  assert.equal(await clients.admin.evaluate('authorizationHash', ids.hajar), codeHash('DEMO-HAJAR'));
  assert.equal(await clients.admin.evaluate('authorizationHash', ids.imane), codeHash('DEMO-IMANE'));
  assert.equal(await clients.admin.evaluate('usedRequests', ids.hajar, '1'), true);
  assert.equal(await clients.admin.evaluate('usedRequests', ids.imane, '1'), true);
  const result = {
    verifiedAt: new Date().toISOString(), successful: true,
    expectedStateSource: 'Recorded A001 demo executed before the scoped down/up/deploy restart (reports/restart.log).',
    checks: ['Immutable administrator retained', 'A001 still borrowed by Imane on both peers', 'Authorization hashes retained', 'Consumed request 1 retained for both borrowers'],
    admin, org1Asset, org2Asset,
  };
  console.log('Persistence verified:', saveReport('restart', result));
} finally {
  for (const client of Object.values(clients)) client.close();
}
