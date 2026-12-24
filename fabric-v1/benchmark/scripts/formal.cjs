'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');const {once}=require('node:events');const {pathToFileURL}=require('node:url');
const {ROOT,FABRIC,REPO,COMPONENTS,json,writeJSON,sha,cmd,guard,inventory,assertPreserved,channelSnapshot,rows}=require('../lib/common.cjs');
const {issueWarmupIdentities}=require('../lib/formal-client.cjs');
const {prepareFormal,formalNetwork}=require('../lib/formal-prepare.cjs');
const {startSampler}=require('../lib/resources.cjs');const {verifyLedger}=require('../lib/ledger.cjs');
const {formalMetrics,aggregate,csv}=require('../lib/formal-metrics.cjs');
async function main(){
  guard();const protocol=json(path.join(ROOT,'formal-protocol.json'));
  if(!protocol.approved||protocol.confirmedBy!=='Hajar'||protocol.warmupTransactions!==8||protocol.durationSeconds!==60||protocol.repetitions!==3)throw new Error('Approved formal protocol mismatch');
  const diagnostic=process.argv.includes('--diagnostic');
  const sessionId=(diagnostic?'formal-diagnostic-':'formal-')+new Date().toISOString().replace(/[^0-9TZ]/g,'')+'-'+crypto.randomBytes(3).toString('hex');
  const outputRoot=path.join(ROOT,'results',sessionId),runtimeRoot=path.join(ROOT,'.runtime',sessionId);
  fs.mkdirSync(outputRoot,{recursive:true});fs.mkdirSync(runtimeRoot,{recursive:true});
  const lockFile=path.join(ROOT,'.runtime/benchmark.lock'),lock=fs.openSync(lockFile,'wx');fs.writeSync(lock,JSON.stringify({pid:process.pid,sessionId})+'\n');
  const preservation=json(path.join(ROOT,'.runtime/formal-initial-preservation.json'));
  const baseline=inventory();let complete=false;const runs=[];let errorText=null;
  try{
    const channel=channelSnapshot(runtimeRoot);
    const {openClient}=await import(pathToFileURL(path.join(FABRIC,'client/gateway.js')));
    const admin=await openClient('admin');let profiles,a001,authorizations;
    try{
      a001=await admin.evaluate('getAsset','A001');
      authorizations={};for(const name of ['hajar','imane']){const c=await openClient(name);try{const id=await c.identity();authorizations[name]={identity:id,digest:await admin.evaluate('authorizationHash',id)};}finally{c.close();}}
      profiles=await issueWarmupIdentities(runtimeRoot,sessionId,admin);
    }finally{admin.close();}
    assertPreserved(preservation);
    const containers=COMPONENTS.map(name=>JSON.parse(cmd('docker',['inspect',name]))[0]).map(c=>({name:c.Name.slice(1),image:c.Config.Image,imageId:c.Image,startedAt:c.State.StartedAt,nanoCpus:c.HostConfig.NanoCpus,cpuSet:c.HostConfig.CpusetCpus,memoryLimit:c.HostConfig.Memory}));
    const sourceFiles=['scripts/formal.cjs','lib/formal-client.cjs','lib/formal-prepare.cjs','lib/formal-metrics.cjs','rate-controls/strict-window.cjs','workloads/formal-borrow.cjs','lib/resources.cjs','lib/ledger.cjs','formal-protocol.json','package-lock.json'];
    writeJSON(path.join(outputRoot,'session.json'),{sessionId,mode:diagnostic?'diagnostic':'formal',recordedAt:new Date().toISOString(),head:cmd('git',['rev-parse','HEAD']).trim(),initialStatus:cmd('git',['status','--short']),protocol,node:process.version,npm:cmd('node',[path.join(ROOT,'.runtime/npm/node_modules/npm/bin/npm-cli.js'),'--version']).trim(),caliper:require('@hyperledger/caliper-cli/package.json').version,os:os.release(),architecture:os.arch(),logicalCpus:os.cpus().length,cpuModels:[...new Set(os.cpus().map(c=>c.model))],memoryBytes:os.totalmem(),freeMemoryBytes:os.freemem(),docker:cmd('docker',['version','--format','{{json .}}']),containers,channel,sourceHashes:Object.fromEntries(sourceFiles.map(f=>[f,sha(path.join(ROOT,f))])),preservationHashes:preservation,baselineFileHashes:baseline,a001Before:a001,authorizationsBefore:authorizations,warmupIdentityMethod:'Eight additional benchmark-only Org1 client certificates, signed by the existing test CA without changing existing files, MSP configuration or identities.',warmupIdentities:profiles.map(p=>({name:p.name,id:p.identity})),measuredIdentities:['hajar','imane'],interRoundPolicy:'Caliper 0.7.1 default five-second pause after warm-up drain; no network or channel setting changed'});
    console.log('SESSION',outputRoot);
    const loads=diagnostic?[2]:protocol.requestedTps;
    for(const requestedTps of loads)for(let repetition=1;repetition<=(diagnostic?1:protocol.repetitions);repetition++){
      const run={id:sessionId+'-tps'+requestedTps+'-r'+repetition,requestedTps,repetition,durationSeconds:diagnostic?3:protocol.durationSeconds,warmupTransactions:8};
      const output=path.join(outputRoot,'tps-'+requestedTps+'-r'+repetition),runtime=path.join(runtimeRoot,'tps-'+requestedTps+'-r'+repetition);
      fs.mkdirSync(output);fs.mkdirSync(runtime);writeJSON(path.join(output,'run.json'),run);console.log('PREPARE',run.id);
      const prepared=await prepareFormal(run,protocol,profiles,output,runtime);
      const networkFile=path.join(runtime,'network.json'),benchmarkFile=path.join(runtime,'benchmark.json'),clockFile=path.join(runtime,'measurement-clock.json');
      writeJSON(networkFile,formalNetwork(profiles));
      const rounds=['warmup','measure'].map(phase=>({label:phase,txNumber:phase==='warmup'?8:requestedTps*run.durationSeconds,rateControl:phase==='warmup'?{type:'fixed-rate',opts:{tps:8}}:{type:path.join(ROOT,'rate-controls/strict-window.cjs'),opts:{tps:requestedTps,durationSeconds:run.durationSeconds,clockFile,outputDir:output}},workload:{module:path.join(ROOT,'workloads/formal-borrow.cjs'),arguments:{phase,dataset:prepared.datasets[phase],outputDir:output,clockFile}}}));
      const bench={test:{name:'Fabric V1 formal '+run.id,description:'8 distinct-user successful warm-up commits; exact-count uniformly paced successful borrowing; 60-second monotonic measurement window; no ZKP',workers:{type:'local',number:protocol.workers},rounds}};
      writeJSON(benchmarkFile,bench);writeJSON(path.join(output,'caliper-benchmark.json'),bench);
      const log=fs.openSync(path.join(output,'caliper.log'),'wx');
      const child=spawn(process.execPath,[path.join(ROOT,'node_modules/@hyperledger/caliper-cli/caliper.js'),'launch','manager','--caliper-workspace',ROOT,'--caliper-networkconfig',networkFile,'--caliper-benchconfig',benchmarkFile,'--caliper-flow-only-test','--caliper-report-path',path.join(output,'caliper.html')],{cwd:runtime,env:{...process.env,CALIPER_FABRIC_GATEWAY_ENABLED:'true'},stdio:['ignore',log,log]});
      const exit=once(child,'exit'),sampler=startSampler(path.join(output,'resources.jsonl'),child.pid,protocol.resourceSampleMilliseconds);
      let code;
      try{[code]=await exit;const clock=fs.existsSync(clockFile)?json(clockFile):null;if(clock&&Date.now()<clock.startMs+run.durationSeconds*1000)await new Promise(r=>setTimeout(r,clock.startMs+run.durationSeconds*1000-Date.now()));}finally{await sampler.stop();fs.closeSync(log);}
      if(code!==0)throw new Error('Caliper failed, exit '+code+'; evidence retained in '+output);
      const clock=json(clockFile);writeJSON(path.join(output,'measurement-window.json'),clock);
      const raw=fs.readdirSync(output).filter(f=>/^(warmup|measure)-worker-\d+\.jsonl$/.test(f)).flatMap(f=>rows(path.join(output,f)));
      const transactions=await verifyLedger(prepared.firstBlockToAudit,raw.filter(r=>r.kind==='completion'),output);
      const summary=formalMetrics(run,clock,transactions,rows(path.join(output,'resources.jsonl')));
      writeJSON(path.join(output,'summary.json'),summary);
      fs.writeFileSync(path.join(output,'transactions.csv'),csv(transactions,['phase','worker','ordinal','identity','assetId','requestId','transactionId','startMs','finishMs','startOffsetMs','finishOffsetMs','scheduledOffsetMs','latencyMs','clientStatus','blockNumber','validationCode','error']),{flag:'wx'});
      runs.push(summary);console.log('RESULT',JSON.stringify({requestedTps,repetition,submitted:summary.submittedTotal,inWindow:summary.confirmedWithinWindow,drain:summary.validDuringDrain,meanMs:summary.meanLatencyMs,medianMs:summary.medianLatencyMs,p95Ms:summary.p95LatencyMs,success:summary.successRate}));
      assertPreserved(preservation);assertPreserved(baseline);
      if(summary.failedOrUnconfirmed||summary.submittedTotal!==requestedTps*run.durationSeconds)throw new Error('Unhealthy formal run; subsequent experiments deferred');
      if(!diagnostic)await new Promise(r=>setTimeout(r,protocol.cooldownSeconds*1000));
    }
    const afterDir=path.join(runtimeRoot,'after');fs.mkdirSync(afterDir);
    const afterChannel=channelSnapshot(afterDir);
    if(JSON.stringify(afterChannel)!==JSON.stringify(channel))throw new Error('Channel configuration changed');
    const adminAfter=await openClient('admin');
    try{
      if(JSON.stringify(await adminAfter.evaluate('getAsset','A001'))!==JSON.stringify(a001))throw new Error('A001 changed');
      for(const value of Object.values(authorizations))if(await adminAfter.evaluate('authorizationHash',value.identity)!==value.digest)throw new Error('Baseline authorization changed');
    }finally{adminAfter.close();}
    writeJSON(path.join(outputRoot,'runs.json'),runs);writeJSON(path.join(outputRoot,'aggregates.json'),aggregate(runs));
    fs.writeFileSync(path.join(outputRoot,'experiments.csv'),csv(runs.filter(Boolean).map(({resources,...r})=>r),Object.keys(runs[0]).filter(k=>k!=='resources')),{flag:'wx'});
    const grouped=aggregate(runs);fs.writeFileSync(path.join(outputRoot,'loads.csv'),csv(grouped,Object.keys(grouped[0])),{flag:'wx'});
    const resourceRows=runs.flatMap(r=>Object.entries(r.resources).map(([component,v])=>({requestedTps:r.requestedTps,repetition:r.repetition,component,...v})));
    fs.writeFileSync(path.join(outputRoot,'resources-experiments.csv'),csv(resourceRows,Object.keys(resourceRows[0])),{flag:'wx'});
    complete=true;console.log('COLLECTION COMPLETE',outputRoot);
  }catch(error){errorText=error.stack;throw error;}
  finally{
    const preserved=(()=>{try{assertPreserved(preservation);assertPreserved(baseline);return true;}catch{return false;}})();
    writeJSON(path.join(outputRoot,'status.json'),{completedAt:new Date().toISOString(),complete,preservedBaselineAndHistoricalEvidence:preserved,completedExperiments:runs.length,expectedExperiments:diagnostic?1:15,measuredRequests:runs.reduce((s,r)=>s+r.submittedTotal,0),expectedMeasuredRequests:diagnostic?6:16380,error:errorText});
    fs.closeSync(lock);fs.unlinkSync(lockFile);
  }
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
