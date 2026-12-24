'use strict';
const { WorkloadModuleBase } = require('@hyperledger/caliper-core');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

class BorrowWorkload extends WorkloadModuleBase {
  async initializeWorkloadModule(workerIndex, totalWorkers, roundIndex, args, sutAdapter, sutContext) {
    await super.initializeWorkloadModule(workerIndex, totalWorkers, roundIndex, args, sutAdapter, sutContext);
    this.position = 0;
    this.dataset = JSON.parse(fs.readFileSync(args.dataset, 'utf8'));
    this.partition = this.dataset.partitions[workerIndex];
    if (!this.partition) throw new Error('Missing pre-provisioned worker partition');
    this.file = path.join(args.outputDir, args.phase + '-worker-' + workerIndex + '.jsonl');
    this.fd = fs.openSync(this.file, 'wx');
    this.worker = workerIndex;
    this.phase = args.phase;
    this.args = args;
  }
  async submitTransaction() {
    const item = this.partition[this.position++];
    if (!item) throw new Error('Prepared assets exhausted; refusing to reuse an asset or request');
    const startMs = Date.now(), started = performance.now();
    fs.writeSync(this.fd, JSON.stringify({ kind: 'submission', phase: this.phase, worker: this.worker, startMs, assetId: item.assetId, requestId: item.requestId, identity: item.identity }) + '\n');
    let record = { kind: 'completion', phase: this.phase, worker: this.worker, startMs, assetId: item.assetId, requestId: item.requestId, identity: item.identity };
    try {
      const status = await this.sutAdapter.sendRequests({
        contractId: 'assetlending', contractFunction: 'borrowAsset',
        contractArguments: [item.assetId, item.code, item.requestId],
        invokerMspId: 'Org1MSP', invokerIdentity: item.identity, readOnly: false,
      });
      record = { ...record, transactionId: status.GetID(), clientStatus: status.GetStatus(), verified: status.IsVerified(), caliperCreateMs: status.GetTimeCreate(), caliperFinalMs: status.GetTimeFinal() };
      if (status.GetStatus() !== 'success') record.error = 'Caliper connector reported failure; see caliper.log and post-run ledger validation.';
    } catch (error) {
      record.clientStatus = 'exception';
      record.error = error.message;
    } finally {
      record.finishMs = Date.now();
      record.latencyMs = performance.now() - started;
      fs.writeSync(this.fd, JSON.stringify(record) + '\n');
    }
  }
  async cleanupWorkloadModule() {
    fs.closeSync(this.fd);
    await super.cleanupWorkloadModule();
  }
}
module.exports.createWorkloadModule = () => new BorrowWorkload();
