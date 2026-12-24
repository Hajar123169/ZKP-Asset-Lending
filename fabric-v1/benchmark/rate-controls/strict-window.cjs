'use strict';
const fs=require('node:fs'),path=require('node:path');
const RateInterface=require('@hyperledger/caliper-core/lib/worker/rate-control/rateInterface');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
class StrictWindow extends RateInterface{
  constructor(...args){super(...args);this.position=0;}
  async clock(){
    if(this.shared)return this.shared;
    if(this.workerIndex===0){
      const gates=Array.from({length:this.numberOfWorkers},(_,i)=>JSON.parse(fs.readFileSync(path.join(this.options.outputDir,'warmup-gate-worker-'+i+'.json'),'utf8')));
      const receipts=gates.flatMap(g=>g.receipts);
      if(receipts.length!==8||new Set(receipts.map(r=>r.identity)).size!==8||!receipts.every(r=>r.success))throw new Error('Eight successful distinct-user warm-up commits are required');
      const startMonoNs=process.hrtime.bigint()+1500000000n;
      const shared={startMonoNs:startMonoNs.toString(),startMs:Date.now()+1500,durationSeconds:this.options.durationSeconds,requestedTps:this.options.tps,warmupSuccessful:8,warmupUsers:8,warmupLatestFinishMs:Math.max(...receipts.map(r=>r.finishMs))};
      fs.writeFileSync(this.options.clockFile,JSON.stringify(shared)+'\n',{flag:'wx'});
    }else{
      const deadline=Date.now()+15000;
      while(!this.shared){
        try{this.shared=JSON.parse(fs.readFileSync(this.options.clockFile,'utf8'));}catch(error){if(Date.now()>deadline)throw error;await sleep(10);}
      }
    }
    this.shared=this.shared||JSON.parse(fs.readFileSync(this.options.clockFile,'utf8'));return this.shared;
  }
  async applyRateControl(){
    const shared=await this.clock();
    const ordinal=this.position++*this.numberOfWorkers+this.workerIndex;
    const targetCount=this.options.tps*this.options.durationSeconds;
    if(ordinal>=targetCount)throw new Error('Strict pacing exceeded the exact request budget');
    const target=BigInt(shared.startMonoNs)+BigInt(Math.round(ordinal*1e9/this.options.tps));
    for(;;){const remain=Number(target-process.hrtime.bigint())/1e6;if(remain<=0)break;await sleep(Math.max(0,remain));}
  }
  async end(){}
}
module.exports.createRateController=(...args)=>new StrictWindow(...args);
