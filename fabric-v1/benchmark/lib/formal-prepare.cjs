'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {FABRIC,writeJSON,limit,height}=require('./common.cjs');
const {networkConfig}=require('./prepare.cjs');
async function prepareFormal(run,protocol,profiles,output,runtime){
  const {openClient,codeHash}=await import(pathToFileURL(path.join(FABRIC,'client/gateway.js')));
  const fd=fs.openSync(path.join(output,'preparation.jsonl'),'wx');
  const admin=await openClient('admin',{onRecord:r=>fs.writeSync(fd,JSON.stringify(r)+'\n')});
  const base=BigInt('0x'+crypto.createHash('sha256').update(run.id).digest('hex').slice(0,48))<<64n;
  let sequence=0;const tasks=[],datasets={};
  try{
    for(const name of ['hajar','imane']){
      const user=await openClient(name);
      try{if(await admin.evaluate('authorizationHash',await user.identity())!==codeHash(name==='hajar'?'DEMO-HAJAR':'DEMO-IMANE'))throw new Error('Baseline authorization changed: '+name);}finally{user.close();}
    }
    for(const phase of ['warmup','measure']){
      const count=phase==='warmup'?8:run.requestedTps*run.durationSeconds;
      const partitions=Array.from({length:protocol.workers},()=>[]);
      for(let ordinal=0;ordinal<count;ordinal++){
        const worker=ordinal%protocol.workers;
        const profile=phase==='warmup'?profiles[ordinal]:{name:worker%2===0?'hajar':'imane',code:worker%2===0?'DEMO-HAJAR':'DEMO-IMANE'};
        const item={assetId:'FML-'+run.id+'-'+sequence,requestId:(base+BigInt(sequence++)).toString(),identity:profile.name,code:profile.code};
        partitions[worker].push(item);tasks.push(item);
      }
      const file=path.join(runtime,phase+'-dataset.json');writeJSON(file,{phase,partitions});datasets[phase]=file;
    }
    const startedAt=new Date().toISOString();
    await limit(tasks,protocol.preparationConcurrency,async item=>{
      const r=await admin.submit('addAsset',item.assetId,'Formal benchmark asset');
      if(!r.successful||!r.result.available)throw new Error('Asset preparation failed');
    });
    const firstBlockToAudit=height();
    writeJSON(path.join(output,'preparation.json'),{startedAt,finishedAt:new Date().toISOString(),successfulAssets:tasks.length,preparedWarmupAssets:8,preparedMeasuredAssets:run.requestedTps*run.durationSeconds,firstBlockToAudit,concurrency:protocol.preparationConcurrency});
    return {datasets,firstBlockToAudit};
  }finally{admin.close();fs.closeSync(fd);}
}
function formalNetwork(profiles){
  const config=networkConfig();
  config.organizations[0].identities.certificates.push(...profiles.map(p=>({name:p.name,clientPrivateKey:{path:p.privateKey},clientSignedCert:{path:p.certificate}})));
  return config;
}
module.exports={prepareFormal,formalNetwork};
