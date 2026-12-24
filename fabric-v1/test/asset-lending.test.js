import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { openClient, codeHash, ZERO_HASH } from '../client/gateway.js';
import { saveReport, summarize } from '../client/report.js';

const runId = Date.now().toString() + '-' + randomBytes(3).toString('hex');
const requestBase = BigInt(Date.now()) << 64n;
const records = [];
const outcomes = [];
const clients = {};
let ids, assetId, request1, request2, index = 0;
const codeH = 'DEMO-HAJAR', codeI = 'DEMO-IMANE';
const test = (name, fn) => it(name, async () => {
  try { await fn(); outcomes.push({ name, passed: true }); }
  catch (error) { outcomes.push({ name, passed: false, error: error.message }); throw error; }
});

before(async () => {
  for (const profile of ['admin', 'hajar', 'imane', 'autre', 'org2admin', 'org2user']) {
    clients[profile] = await openClient(profile, { onRecord: (record) => records.push(record) });
  }
  ids = Object.fromEntries(await Promise.all(Object.entries(clients).map(async ([name, client]) => [name, await client.identity()])));
});
after(() => {
  for (const client of Object.values(clients)) client.close();
  const file = saveReport('functional-tests', {
    runId, recordedAt: new Date().toISOString(),
    environment: { node: process.version, platform: process.platform, arch: process.arch, channel: 'assetlending', chaincode: 'assetlending' },
    passed: outcomes.filter((outcome) => outcome.passed && !outcome.transactions).length,
    failed: outcomes.filter((outcome) => !outcome.passed).length,
    outcomes: outcomes.filter((outcome) => !outcome.transactions),
    concurrencyEvidence: outcomes.filter((outcome) => outcome.transactions),
    confirmationTimes: summarize(records), transactions: records,
  });
  console.log('Actual network test report:', file);
});

describe('AssetLending | Fabric V1 sans ZKP | real network', () => {
  beforeEach(async () => {
    index++;
    assetId = 'TEST-' + runId + '-' + index;
    request1 = (requestBase + BigInt(index * 10)).toString();
    request2 = (BigInt(request1) + 1n).toString();
    await clients.admin.submit('addAsset', assetId, 'Ordinateur portable');
    await clients.admin.submit('setAuthorization', ids.hajar, codeHash(codeH));
    await clients.admin.submit('setAuthorization', ids.imane, codeHash(codeI));
  });
  const borrow = () => clients.hajar.submit('borrowAsset', assetId, codeH, request1);

  test('ETH01 enregistre un ordinateur disponible', async () => {
    assert.equal(await clients.admin.evaluate('admin'), ids.admin);
    assert.deepEqual(await clients.admin.evaluate('getAsset', assetId), {
      name: 'Ordinateur portable', available: true, borrower: null,
    });
  });
  test('ETH02 réserve à l’administration les ajouts et les autorisations', async () => {
    await assert.rejects(clients.hajar.submit('addAsset', assetId + '-2', 'Tablette'), /Admin uniquement/);
    await assert.rejects(clients.autre.submit('setAuthorization', ids.autre, codeHash('abc')), /Admin uniquement/);
  });
  test('ETH03 refuse une référence vide, un doublon et une identité nulle', async () => {
    await assert.rejects(clients.admin.submit('addAsset', '', 'Tablette'), /Identifiant ou nom vide/);
    await assert.rejects(clients.admin.submit('addAsset', assetId + '-2', ''), /Identifiant ou nom vide/);
    await assert.rejects(clients.admin.submit('addAsset', assetId, 'Tablette'), /Actif deja enregistre/);
    await assert.rejects(clients.admin.submit('setAuthorization', '', codeHash('abc')), /Adresse invalide/);
    await assert.rejects(clients.admin.submit('setAuthorization', '0x' + '0'.repeat(40), codeHash('abc')), /Adresse invalide/);
  });
  test('ETH04 refuse le prêt d’un actif inconnu', async () => {
    await assert.rejects(clients.hajar.submit('borrowAsset', 'INCONNU-' + runId, codeH, request1), /Actif inconnu/);
  });
  test('ETH05 refuse un compte non inscrit, même avec le code de Hajar', async () => {
    await assert.rejects(clients.autre.submit('borrowAsset', assetId, codeH, request1), /Compte non autorise/);
    assert.equal((await clients.admin.evaluate('getAsset', assetId)).available, true);
  });
  test('ETH06 refuse un code incorrect sans consommer la demande', async () => {
    await assert.rejects(clients.hajar.submit('borrowAsset', assetId, codeI, request1), /Autorisation invalide/);
    assert.equal(await clients.admin.evaluate('usedRequests', ids.hajar, request1), false);
    await borrow();
  });
  test('ETH07 valide un prêt, inscrit son titulaire et émet un événement', async () => {
    const receipt = await borrow();
    const asset = await clients.admin.evaluate('getAsset', assetId);
    assert.equal(asset.available, false);
    assert.equal(asset.borrower, ids.hajar);
    assert.equal(await clients.admin.evaluate('usedRequests', ids.hajar, request1), true);
    assert.equal(receipt.validationCode, 0);
    assert.ok(receipt.confirmationMs > 0);
    const event = await clients.admin.eventFor(receipt);
    assert.equal(event.name, 'AssetBorrowed');
    assert.deepEqual(event.payload, { assetId, borrower: ids.hajar, requestId: request1 });
  });
  test('ETH08 empêche le double prêt puis permet un autre emprunteur après retour', async () => {
    await borrow();
    await assert.rejects(clients.imane.submit('borrowAsset', assetId, codeI, request1), /Actif deja emprunte/);
    assert.equal((await clients.admin.evaluate('getAsset', assetId)).borrower, ids.hajar);
    await clients.hajar.submit('returnAsset', assetId);
    await clients.imane.submit('borrowAsset', assetId, codeI, request1);
    assert.equal((await clients.admin.evaluate('getAsset', assetId)).borrower, ids.imane);
  });
  test('ETH09 réserve le retour à la personne qui a emprunté', async () => {
    await borrow();
    await assert.rejects(clients.imane.submit('returnAsset', assetId), /Retour reserve/);
    await assert.rejects(clients.admin.submit('returnAsset', assetId), /Retour reserve/);
    const receipt = await clients.hajar.submit('returnAsset', assetId);
    assert.deepEqual(await clients.admin.evaluate('getAsset', assetId), {
      name: 'Ordinateur portable', available: true, borrower: null,
    });
    assert.equal((await clients.admin.eventFor(receipt)).name, 'AssetReturned');
  });
  test('ETH10 refuse le rejeu après retour puis accepte un nouveau numéro', async () => {
    await borrow();
    await clients.hajar.submit('returnAsset', assetId);
    await assert.rejects(borrow(), /Demande deja utilisee/);
    await clients.hajar.submit('borrowAsset', assetId, codeH, request2);
  });
  test('ETH11 autorise le retour après révocation et empêche tout nouveau prêt', async () => {
    await borrow();
    await clients.admin.submit('setAuthorization', ids.hajar, ZERO_HASH);
    assert.equal(await clients.admin.evaluate('authorizationHash', ids.hajar), ZERO_HASH);
    await clients.hajar.submit('returnAsset', assetId);
    await assert.rejects(clients.hajar.submit('borrowAsset', assetId, codeH, request2), /Compte non autorise/);
  });
  test('refuse un code vide sans consommer la demande', async () => {
    await assert.rejects(clients.hajar.submit('borrowAsset', assetId, '', request1), /Autorisation invalide/);
    assert.equal(await clients.admin.evaluate('usedRequests', ids.hajar, request1), false);
    await borrow();
  });
  test('refuse les lectures et retours inconnus et le retour d’un actif libre', async () => {
    await assert.rejects(clients.admin.evaluate('getAsset', 'MISSING-' + runId), /Actif inconnu/);
    await assert.rejects(clients.hajar.submit('returnAsset', 'MISSING-' + runId), /Actif inconnu/);
    await assert.rejects(clients.hajar.submit('returnAsset', assetId), /Retour reserve/);
  });
  test('partage les numéros consommés entre tous les actifs d’une même identité', async () => {
    await borrow();
    await clients.hajar.submit('returnAsset', assetId);
    const second = assetId + '-2';
    await clients.admin.submit('addAsset', second, 'Tablette');
    await assert.rejects(clients.hajar.submit('borrowAsset', second, codeH, request1), /Demande deja utilisee/);
    assert.equal((await clients.admin.evaluate('getAsset', second)).available, true);
  });
  test('permet un code réutilisable avec de nouveaux numéros et met à jour son empreinte', async () => {
    await borrow();
    await clients.hajar.submit('returnAsset', assetId);
    await clients.hajar.submit('borrowAsset', assetId, codeH, request2);
    await clients.hajar.submit('returnAsset', assetId);
    const newRequest = (BigInt(request2) + 1n).toString();
    await clients.admin.submit('setAuthorization', ids.hajar, codeHash('DEMO-NOUVEAU'));
    await assert.rejects(clients.hajar.submit('borrowAsset', assetId, codeH, newRequest), /Autorisation invalide/);
    await clients.hajar.submit('borrowAsset', assetId, 'DEMO-NOUVEAU', newRequest);
  });
  test('normalise les uint256 et refuse les numéros et empreintes invalides', async () => {
    await borrow();
    await clients.hajar.submit('returnAsset', assetId);
    await assert.rejects(clients.hajar.submit('borrowAsset', assetId, codeH, '00' + request1), /Demande deja utilisee/);
    for (const invalid of ['-1', '1.5', '', (1n << 256n).toString()]) {
      await assert.rejects(clients.hajar.submit('borrowAsset', assetId, codeH, invalid), /Identifiant de demande invalide/);
    }
    await assert.rejects(clients.admin.submit('setAuthorization', ids.hajar, 'abc'), /Empreinte invalide/);
    assert.equal(await clients.admin.evaluate('authorizationHash', ids.hajar), codeHash(codeH));
    const max = ((1n << 256n) - 1n - BigInt(Date.now())).toString();
    await clients.hajar.submit('borrowAsset', assetId, codeH, max);
  });
  test('interdit les permissions admin à Org2 et lie les prêts à une identité signée', async () => {
    await assert.rejects(clients.org2admin.submit('addAsset', assetId + '-2', 'Tablette'), /Admin uniquement/);
    await assert.rejects(clients.org2admin.submit('setAuthorization', ids.autre, codeHash('abc')), /Admin uniquement/);
    await assert.rejects(clients.autre.submit('InitLedger'), /Deja initialise/);
    assert.equal(await clients.admin.evaluate('admin'), ids.admin);
    await clients.admin.submit('setAuthorization', ids.org2user, codeHash('DEMO-ORG2'));
    await clients.org2user.submit('borrowAsset', assetId, 'DEMO-ORG2', request1);
    assert.equal((await clients.org2user.evaluate('getAsset', assetId)).borrower, ids.org2user);
    await assert.rejects(clients.hajar.submit('returnAsset', assetId), /Retour reserve/);
    await clients.org2user.submit('returnAsset', assetId);
  });
  test('rejette un certificat valide signé avec une autre clé privée', async () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const forged = await openClient('hajar', { privateKeyOverride: privateKey });
    try {
      await assert.rejects(forged.evaluate('getIdentity'));
    } finally { forged.close(); }
  });
  test('MVCC empêche deux emprunts concurrents déjà endossés', async () => {
    const proposals = [
      clients.hajar.contract.newProposal('borrowAsset', { arguments: [assetId, codeH, request1] }),
      clients.imane.contract.newProposal('borrowAsset', { arguments: [assetId, codeI, request1] }),
    ];
    // Both endorsements read the same available asset before either is submitted.
    const transactions = await Promise.all(proposals.map((proposal) => proposal.endorse()));
    const commits = await Promise.all(transactions.map((transaction) => transaction.submit()));
    const statuses = await Promise.all(commits.map((commit) => commit.getStatus()));
    const winner = statuses.findIndex((status) => status.successful);
    assert.equal(statuses.filter((status) => status.successful).length, 1);
    assert.equal(statuses[1 - winner].code, 11); // MVCC_READ_CONFLICT
    const names = ['hajar', 'imane'];
    assert.equal((await clients.admin.evaluate('getAsset', assetId)).borrower, ids[names[winner]]);
    assert.equal(await clients.admin.evaluate('usedRequests', ids[names[winner]], request1), true);
    assert.equal(await clients.admin.evaluate('usedRequests', ids[names[1 - winner]], request1), false);
    outcomes.push({
      name: 'MVCC actual commit evidence', passed: true,
      transactions: statuses.map((status, i) => ({
        transactionId: proposals[i].getTransactionId(), code: status.code,
        successful: status.successful, blockNumber: status.blockNumber.toString(),
      })),
    });
  });
  test('MVCC empêche le rejeu concurrent du même numéro sur deux actifs', async () => {
    const second = assetId + '-2';
    await clients.admin.submit('addAsset', second, 'Tablette');
    const proposals = [assetId, second].map((id) => clients.hajar.contract.newProposal('borrowAsset', { arguments: [id, codeH, request1] }));
    const transactions = await Promise.all(proposals.map((proposal) => proposal.endorse()));
    const commits = await Promise.all(transactions.map((transaction) => transaction.submit()));
    const statuses = await Promise.all(commits.map((commit) => commit.getStatus()));
    assert.equal(statuses.filter((status) => status.successful).length, 1);
    assert.equal(statuses.find((status) => !status.successful).code, 11);
    const assets = await Promise.all([assetId, second].map((id) => clients.admin.evaluate('getAsset', id)));
    assert.equal(assets.filter((asset) => !asset.available).length, 1);
    outcomes.push({
      name: 'Concurrent replay actual commit evidence', passed: true,
      transactions: statuses.map((status, i) => ({
        transactionId: proposals[i].getTransactionId(), code: status.code,
        successful: status.successful, blockNumber: status.blockNumber.toString(),
      })),
    });
  });
});
