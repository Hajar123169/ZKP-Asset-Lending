'use strict';
const {WorkloadModuleBase}=require('@hyperledger/caliper-core');
const fs=require('node:fs'),path=require('node:path');
class FormalBorrow extends WorkloadModuleBase{
  async initializeWorkloadModule(workerIndex,totalWorkers,roundIndex,args,sutAdapter,sutContext){
    await super.initializeWorkloadModule(workerIndex,totalWorkers,roundIndex,args,sutAdapter,sutContext);
    this.args=args;this.worker=workerIndex;this.workers=totalWorkers;this.position=0;this.receipts=[];
    this.partition=JSON.parse(fs.readFileSync(args.dataset,'utf8')).partitions[workerIndex];
    this.fd=fs.openSync(path.join(args.outputDir,args.phase+'-worker-'+workerIndex+'.jsonl'),'wx');
  }
  async submitTransaction(){
    const ordinal=this.position*this.workers+this.worker,item=this.partition[this.position++];
    if(!item)throw new Error('Prepared asset partition exhausted');
    if(this.args.phase==='measure'&&!this.clock)this.clock=JSON.parse(fs.readFileSync(this.args.clockFile,'utf8'));
    const startMono=process.hrtime.bigint(),startMs=Date.now();
    const offset=this.clock?Number(startMono-BigInt(this.clock.startMonoNs))/1e6:null;
    let row={kind:'completion',phase:this.args.phase,worker:this.worker,ordinal,startMs,startOffsetMs:offset,scheduledOffsetMs:this.clock?ordinal*1000/this.clock.requestedTps:null,assetId:item.assetId,requestId:item.requestId,identity:item.identity};
    fs.writeSync(this.fd,JSON.stringify({...row,kind:'submission'})+'\n');
    try{
      const status=await this.sutAdapter.sendRequests({contractId:'assetlending',contractFunction:'borrowAsset',contractArguments:[item.assetId,item.code,item.requestId],invokerMspId:'Org1MSP',invokerIdentity:item.identity,readOnly:false});
      row.transactionId=status.GetID();row.clientStatus=status.GetStatus();row.verified=status.IsVerified();
      if(row.clientStatus!=='success')row.error='Caliper reported failure; consult its log and independent ledger evidence.';
    }catch(error){row.clientStatus='exception';row.error=error.message;}
    finally{
      const finish=process.hrtime.bigint();row.finishMs=Date.now();row.latencyMs=Number(finish-startMono)/1e6;
      row.finishOffsetMs=this.clock?Number(finish-BigInt(this.clock.startMonoNs))/1e6:null;
      fs.writeSync(this.fd,JSON.stringify(row)+'\n');this.receipts.push({identity:item.identity,success:row.clientStatus==='success',transactionId:row.transactionId,finishMs:row.finishMs});
    }
  }
  async cleanupWorkloadModule(){
    fs.closeSync(this.fd);
    if(this.args.phase==='warmup'){
      if(this.receipts.length!==4||!this.receipts.every(r=>r.success))throw new Error('Warm-up must commit four valid transactions per worker');
      fs.writeFileSync(path.join(this.args.outputDir,'warmup-gate-worker-'+this.worker+'.json'),JSON.stringify({worker:this.worker,receipts:this.receipts})+'\n',{flag:'wx'});
    }
    await super.cleanupWorkloadModule();
  }
}
module.exports.createWorkloadModule=()=>new FormalBorrow();
