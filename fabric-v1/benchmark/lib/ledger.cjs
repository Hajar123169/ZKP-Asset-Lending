'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { FABRIC, height, writeJSON } = require('./common.cjs');

async function verifyLedger(firstBlock, transactions, output) {
  const { openClient } = await import(pathToFileURL(path.join(FABRIC, 'client/gateway.js')));
  const client = await openClient('hajar');
  const lastBlock = height() - 1;
  const wanted = new Set(transactions.map(row => row.transactionId).filter(Boolean));
  const evidence = new Map();
  const events = await client.network.getFilteredBlockEvents({ startBlock: BigInt(firstBlock) });
  const timer = setTimeout(() => events.close(), 20000);
  let reachedLast = false;
  try {
    for await (const block of events) {
      for (const transaction of block.getFilteredTransactionsList()) {
        if (wanted.has(transaction.getTxid())) evidence.set(transaction.getTxid(), {
          transactionId: transaction.getTxid(), blockNumber: String(block.getNumber()), validationCode: transaction.getTxValidationCode(),
        });
      }
      if (BigInt(block.getNumber()) >= BigInt(lastBlock)) { reachedLast = true; break; }
    }
  } finally { clearTimeout(timer); events.close(); client.close(); }
  writeJSON(path.join(output, 'ledger-validation.json'), { firstBlock, lastBlock, reachedLast, transactions: [...evidence.values()] });
  if (!reachedLast) throw new Error('Ledger validation stream did not reach the post-run head');
  const enriched = transactions.map(row => ({ ...row, ...(evidence.get(row.transactionId) || { blockNumber: null, validationCode: null }) }));
  const unexplained = enriched.filter(row => row.clientStatus === 'success' && row.validationCode !== 0);
  if (unexplained.length) throw new Error('Successful Caliper transactions missing VALID ledger evidence: ' + unexplained.length);
  fs.writeFileSync(path.join(output, 'transactions.jsonl'), enriched.map(row => JSON.stringify(row)).join('\n') + '\n', { flag: 'wx' });
  return enriched;
}
module.exports = { verifyLedger };
