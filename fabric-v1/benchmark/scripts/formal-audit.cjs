'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const sharp=require('sharp');
const {ROOT,FABRIC,json,rows,sha,cmd,guard,writeJSON,assertPreserved,channelSnapshot,peer}=require('../lib/common.cjs');
const {formalMetrics,aggregate,csv}=require('../lib/formal-metrics.cjs');
const {mean,quantile}=require('../lib/metrics.cjs');
const {median}=require('../lib/formal-metrics.cjs');
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const f=path.join(dir,e.name);assert.ok(!e.isSymbolicLink());return e.isDirectory()?walk(f):[f];});}
async function audit(directory){
 guard();const session=json(path.join(directory,'session.json')),status=json(path.join(directory,'status.json')),runs=json(path.join(directory,'runs.json'));
 assert.equal(session.mode,'formal');assert.ok(status.complete&&status.preservedBaselineAndHistoricalEvidence);assert.equal(runs.length,15);
 assert.equal(status.measuredRequests,16380);assertPreserved(session.preservationHashes);assertPreserved(session.baselineFileHashes);
 for(const [file,digest]of Object.entries(session.sourceHashes))assert.equal(sha(path.join(ROOT,file)),digest,'Collection source changed: '+file);
 const allAssets=new Set(),allRequests=new Set(),allIds=new Set();let warmCount=0,measuredCount=0,within=0,drain=0,late=0,failures=0;
 const pools=new Map();
 for(const run of runs){
  const dir=path.join(directory,'tps-'+run.requestedTps+'-r'+run.repetition),raw=rows(path.join(dir,'transactions.jsonl'));
  const ledger=new Map(json(path.join(dir,'ledger-validation.json')).transactions.map(r=>[r.transactionId,r]));
  const submissions=fs.readdirSync(dir).filter(f=>/^(warmup|measure)-worker-\d+\.jsonl$/.test(f)).flatMap(f=>rows(path.join(dir,f))).filter(r=>r.kind==='submission');
  assert.equal(raw.length,submissions.length);assert.equal(raw.filter(r=>r.phase==='measure').length,run.requestedTps*60);
  const warm=raw.filter(r=>r.phase==='warmup');assert.equal(warm.length,8);assert.equal(new Set(warm.map(r=>r.identity)).size,8);
  const window=json(path.join(dir,'measurement-window.json'));
  assert.ok(warm.every(r=>r.finishMs<window.startMs&&r.clientStatus==='success'&&r.validationCode===0));
  assert.equal(window.durationSeconds,60);
  for(const row of raw){
   assert.ok(!allAssets.has(row.assetId));allAssets.add(row.assetId);
   assert.ok(!allRequests.has(row.requestId));allRequests.add(row.requestId);
   assert.ok(!allIds.has(row.transactionId));allIds.add(row.transactionId);
   assert.equal(ledger.get(row.transactionId)?.validationCode,row.validationCode);
   if(row.clientStatus==='success')assert.equal(row.validationCode,0);
  }
  const result=formalMetrics(json(path.join(dir,'run.json')),window,raw,rows(path.join(dir,'resources.jsonl')));
  assert.deepEqual(result,run);
  assert.equal(Object.keys(run.resources).length,6);
  for(const resource of Object.values(run.resources)){assert.ok(resource.samples>=48);assert.equal(resource.errorSamples,0);assert.ok(resource.sampledPeakRamMiB>0);assert.ok(Number.isFinite(resource.meanCpuPercent)&&resource.meanCpuPercent>=0);}
  const values=raw.filter(r=>r.phase==='measure'&&r.startOffsetMs>=0&&r.startOffsetMs<60000&&r.validationCode===0&&r.clientStatus==='success').map(r=>r.latencyMs);
  const pool=pools.get(run.requestedTps)||[];pool.push(...values);pools.set(run.requestedTps,pool);
  warmCount+=warm.length;measuredCount+=run.submittedTotal;within+=run.confirmedWithinWindow;drain+=run.validDuringDrain;late+=run.lateSubmissions;failures+=run.failedOrUnconfirmed;
 }
 assert.equal(warmCount,120);assert.equal(measuredCount,16380);
 assert.deepEqual(aggregate(runs),json(path.join(directory,'aggregates.json')));
 const pooled=json(path.join(directory,'aggregates-pooled.json'));
 for(const row of pooled){const pool=pools.get(row.requestedTps);assert.equal(row.meanLatencyMsPooled,mean(pool));assert.equal(row.medianLatencyMsPooled,median(pool));assert.equal(row.p95LatencyMsPooled,quantile(pool,.95));assert.equal(row.repetitions,3);}
 for(const requestedTps of [1,5,10,25,50])assert.deepEqual(runs.filter(r=>r.requestedTps===requestedTps).map(r=>r.repetition),[1,2,3]);
 const header=fs.readFileSync(path.join(directory,'dashboard.html'),'utf8');
 assert.ok(header.includes('Benchmark de performance — Hyperledger Fabric V1 sans ZKP'));assert.ok(header.includes('lang="fr"'));assert.ok(!/@@[A-Z]+@@/.test(header));
 assert.equal((header.match(/data-load="/g)||[]).length,15);
 const pngs=[];
 for(const name of ['debit','latence','cpu','ram','succes','tardives']){
  const file=path.join(directory,'charts',name+'.png'),metadata=await sharp(file).metadata();
  assert.equal(metadata.width,3600);assert.equal(metadata.density,300);assert.equal(metadata.format,'png');pngs.push({file:'charts/'+name+'.png',width:metadata.width,height:metadata.height,density:metadata.density});
 }
 const runtime=path.join(ROOT,'.runtime/audit-formal-'+Date.now());fs.mkdirSync(runtime);
 assert.deepEqual(channelSnapshot(runtime),session.channel);
 const definition=JSON.parse(peer(['peer','lifecycle','chaincode','querycommitted','-C','assetlending','-n','assetlending','--output','json']));
 assert.equal(definition.version,'1.0.0');assert.equal(Number(definition.sequence),1);assert.equal(definition.init_required,true);
 assert.equal(definition.approvals.Org1MSP,true);assert.equal(definition.approvals.Org2MSP,true);

 const a001=JSON.parse(cmd('node',[path.join(FABRIC,'client/cli.js'),'admin','getAsset','A001']));assert.deepEqual(a001,session.a001Before);
 for(const c of session.containers){
  const current=JSON.parse(cmd('docker',['inspect',c.name]))[0];
  assert.equal(current.Image,c.imageId);assert.equal(current.State.StartedAt,c.startedAt);
  assert.equal(current.HostConfig.NanoCpus,c.nanoCpus);assert.equal(current.HostConfig.CpusetCpus,c.cpuSet);assert.equal(current.HostConfig.Memory,c.memoryLimit);
 }
 for(const value of Object.values(session.authorizationsBefore)){
  const actual=JSON.parse(cmd('node',[path.join(FABRIC,'client/cli.js'),'admin','authorizationHash',value.identity]));
  assert.equal(actual,value.digest);
 }

 const forbidden=new RegExp('-----BEGIN '+'(?:[A-Z ]*PRIVATE KEY|CERTIFICATE)-----');
 const publicFiles=walk(directory);
 for(const file of publicFiles){const ext=path.extname(file);if(['.json','.jsonl','.csv','.md','.html','.log','.svg'].includes(ext)){const text=fs.readFileSync(file,'utf8');assert.ok(!forbidden.test(text),'Credential material in '+file);}}
 const eligible=cmd('git',['ls-files','--others','--exclude-standard','-z','--','fabric-v1/benchmark']).split('\0').filter(Boolean);
 for(const file of eligible)assert.ok(!file.includes('/.runtime/')&&!file.includes('/node_modules/')&&!/\.(pem|key|crt|cert|csr)$/.test(file));
 const artifactHashes=Object.fromEntries(publicFiles.map(file=>[path.relative(directory,file),sha(file)]));
 const auditResult={checkedAt:new Date().toISOString(),passed:true,experiments:15,requestedGrid:[1,5,10,25,50],measuredRequests:measuredCount,successfulWarmupTransactions:warmCount,distinctWarmupUsers:8,confirmedWithinWindow:within,validDuringDrain:drain,lateSubmissions:late,failedOrUnconfirmed:failures,originalFilesChecked:Object.keys(session.preservationHashes).length,checks:['Historical pilot and functional evidence unchanged byte-for-byte','Original identity, CA and certificate files unchanged','A001 and historical application source unchanged','Channel configuration block, BatchTimeout=1s and MaxMessageCount=10 unchanged','Exact count and 60-second monotonic windows for all 15 experiments','Eight distinct authenticated warm-up users, all warm-up commits before each window','Unique assets, requests and transaction IDs across warm-up and measured traffic','Raw metrics and pooled aggregates recompute exactly','Independent ledger validation codes match every successful receipt','Six-component CPU/RAM coverage and no resource collection errors','Responsive French dashboard has all 15 experiment rows','Six 3600-pixel PNGs with 300-dpi metadata','No private certificates or keys in public result text; runtime artifacts excluded from Git'],pngs,artifactHashes,commitOrPushPerformed:false};
 if(process.argv.includes('--verify-only')){
  const existing=json(path.join(directory,'AUDIT.json'));
  for(const key of ['experiments','requestedGrid','measuredRequests','successfulWarmupTransactions','distinctWarmupUsers','confirmedWithinWindow','validDuringDrain','lateSubmissions','failedOrUnconfirmed','originalFilesChecked','pngs'])assert.deepEqual(auditResult[key],existing[key]);
  for(const [file,digest]of Object.entries(existing.artifactHashes))assert.equal(sha(path.join(directory,file)),digest,'Recorded artifact changed: '+file);
 }else writeJSON(path.join(directory,'AUDIT.json'),auditResult);
 console.log('FINAL AUDIT PASSED',JSON.stringify({measuredCount,warmCount,within,drain,late,failures}));
}
if(require.main===module)audit(path.resolve(process.argv[2]||'')).catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={audit};
