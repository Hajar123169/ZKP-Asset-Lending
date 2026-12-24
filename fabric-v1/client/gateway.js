import * as grpc from '@grpc/grpc-js';
import { connect, hash, signers } from '@hyperledger/fabric-gateway';
import { createHash, createPrivateKey } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const ZERO_HASH = '0x' + '0'.repeat(64);
export const codeHash = (code) => '0x' + createHash('sha256').update(code, 'utf8').digest('hex');
const profiles = {
  admin: { org: 1, user: 'Admin' },
  hajar: { org: 1, user: 'User1' },
  imane: { org: 1, user: 'User2' },
  autre: { org: 1, user: 'User3' },
  org2admin: { org: 2, user: 'Admin' },
  org2user: { org: 2, user: 'User1' },
};

async function onlyFile(directory) {
  const files = await readdir(directory);
  if (files.length !== 1) throw new Error('Expected exactly one credential file in ' + directory);
  return readFile(path.join(directory, files[0]));
}

function decode(bytes) { return JSON.parse(Buffer.from(bytes).toString('utf8')); }
export function describeError(error) {
  return [error.message, ...(error.details || []).map((detail) => detail.message)].filter(Boolean).join(' | ');
}

export async function openClient(profile = 'admin', { onRecord = () => {}, privateKeyOverride } = {}) {
  const selected = profiles[profile];
  if (!selected) throw new Error('Unknown local test identity: ' + profile);
  const { org, user } = selected;
  const domain = 'org' + org + '.g10.example.com';
  const base = path.join(ROOT, '.runtime/crypto/peerOrganizations', domain);
  const msp = path.join(base, 'users', user + '@' + domain, 'msp');
  const [credentials, keyBytes, tlsRoot] = await Promise.all([
    onlyFile(path.join(msp, 'signcerts')),
    onlyFile(path.join(msp, 'keystore')),
    readFile(path.join(base, 'peers', 'peer0.' + domain, 'tls/ca.crt')),
  ]);
  const client = new grpc.Client(
    'localhost:' + (org === 1 ? 17051 : 19051),
    grpc.credentials.createSsl(tlsRoot),
    { 'grpc.ssl_target_name_override': 'peer0.' + domain },
  );
  const gateway = connect({
    client,
    identity: { mspId: 'Org' + org + 'MSP', credentials },
    signer: signers.newPrivateKeySigner(privateKeyOverride || createPrivateKey(keyBytes)),
    hash: hash.sha256,
    evaluateOptions: () => ({ deadline: Date.now() + 15000 }),
    endorseOptions: () => ({ deadline: Date.now() + 30000 }),
    submitOptions: () => ({ deadline: Date.now() + 15000 }),
    commitStatusOptions: () => ({ deadline: Date.now() + 60000 }),
  });
  const network = gateway.getNetwork('assetlending');
  const contract = network.getContract('assetlending', 'AssetLending');

  async function evaluate(name, ...args) {
    return decode(await contract.evaluateTransaction(name, ...args.map(String)));
  }

  // Times start before endorsement and end only after the gateway reports the committed status.
  async function submit(name, ...args) {
    const startedAt = new Date().toISOString();
    const start = performance.now();
    const proposal = contract.newProposal(name, { arguments: args.map(String) });
    const transactionId = proposal.getTransactionId();
    let phase = 'endorsement';
    let endorseMs, submitMs, status;
    try {
      const transaction = await proposal.endorse();
      endorseMs = performance.now() - start;
      phase = 'submission';
      const submitted = performance.now();
      const commit = await transaction.submit();
      submitMs = performance.now() - submitted;
      phase = 'commit';
      const waiting = performance.now();
      status = await commit.getStatus();
      const receipt = {
        profile, function: name, startedAt, transactionId,
        blockNumber: status.blockNumber.toString(), validationCode: status.code,
        successful: status.successful, endorseMs, submitMs,
        commitWaitMs: performance.now() - waiting,
        confirmationMs: performance.now() - start,
      };
      if (!status.successful) {
        const error = new Error('Transaction invalid at commit: validation code ' + status.code);
        error.receipt = receipt;
        throw error;
      }
      onRecord(receipt);
      return { ...receipt, result: decode(transaction.getResult()) };
    } catch (cause) {
      const record = cause.receipt || {
        profile, function: name, startedAt, transactionId, phase,
        successful: false, blockNumber: status?.blockNumber?.toString() || null,
        validationCode: status?.code ?? null,
        elapsedMs: performance.now() - start,
      };
      record.error = describeError(cause);
      onRecord(record);
      const error = new Error(record.error, { cause });
      error.receipt = record;
      throw error;
    }
  }

  async function eventFor(receipt) {
    const events = await network.getChaincodeEvents('assetlending', { startBlock: BigInt(receipt.blockNumber) });
    const timeout = setTimeout(() => events.close(), 15000);
    try {
      for await (const event of events) {
        if (event.transactionId === receipt.transactionId) {
          return { name: event.eventName, transactionId: event.transactionId, payload: decode(event.payload) };
        }
      }
      throw new Error('Expected committed chaincode event was not received');
    } finally {
      clearTimeout(timeout);
      events.close();
    }
  }

  return {
    profile, contract, network, evaluate, submit, eventFor,
    async identity() { return (await evaluate('getIdentity')).id; },
    close() { gateway.close(); client.close(); },
  };
}
