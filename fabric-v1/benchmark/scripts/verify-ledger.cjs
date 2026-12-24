'use strict';
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {FABRIC,json,rows}=require('../lib/common.cjs');
async function verify(directory){
 const runs=json(path.join(directory,'runs.json')),expected=new Map();let first=Infinity,last=0;
 for(const run of runs){
  const folder=path.join(directory,'tps-'+run.requestedTps+'-r'+run.repetition),ledger=json(path.join(folder,'ledger-validation.json'));
  first=Math.min(first,ledger.firstBlock);last=Math.max(last,ledger.lastBlock);
  for(const row of rows(path.join(folder,'transactions.jsonl'))){
   if(expected.has(row.transactionId))throw new Error('Duplicate transaction ID in saved evidence');
   expected.set(row.transactionId,{blockNumber:row.blockNumber,validationCode:row.validationCode});
  }
 }
 const {openClient}=await import(pathToFileURL(path.join(FABRIC,'client/gateway.js')));
 const client=await openClient('hajar');let events,timer,reached=false;
 const found=new Set();let blocks=0;
 try{
  events=await client.network.getFilteredBlockEvents({startBlock:BigInt(first)});
  timer=setTimeout(()=>events.close(),45000);
  for await(const block of events){
   blocks++;
   for(const tx of block.getFilteredTransactionsList()){
    const saved=expected.get(tx.getTxid());if(!saved)continue;
    if(String(block.getNumber())!==saved.blockNumber||tx.getTxValidationCode()!==saved.validationCode)throw new Error('Live ledger differs for transaction '+tx.getTxid());
    found.add(tx.getTxid());
   }
   if(BigInt(block.getNumber())>=BigInt(last)){reached=true;break;}
  }
 }finally{if(timer)clearTimeout(timer);events?.close();client.close();}
 if(!reached||found.size!==expected.size)throw new Error('Incomplete live ledger verification: '+found.size+'/'+expected.size);
 return {passed:true,firstBlock:first,lastBlock:last,blocksRead:blocks,matchedTransactions:found.size,expectedTransactions:expected.size,method:'Authenticated read-only filtered-block stream; saved transaction IDs, block numbers and validation codes compared with the live ledger.'};
}
if(require.main===module)verify(path.resolve(process.argv[2]||'')).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={verify};
