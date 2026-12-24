'use strict';
const {mean,quantile,csv}=require('./metrics.cjs');
function median(values){if(!values.length)return null;const s=[...values].sort((a,b)=>a-b);return(s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2;}
function sd(values){if(values.length<2)return 0;const m=mean(values);return Math.sqrt(values.reduce((s,v)=>s+(v-m)**2,0)/(values.length-1));}
function formalMetrics(run,clock,transactions,samples){
  const duration=run.durationSeconds*1000;
  const all=transactions.filter(r=>r.phase==='measure'),warm=transactions.filter(r=>r.phase==='warmup');
  if(warm.length!==8||new Set(warm.map(r=>r.identity)).size!==8||!warm.every(r=>r.validationCode===0&&r.clientStatus==='success'))throw new Error('Warm-up evidence invalid');
  if(warm.some(r=>r.finishMs>=clock.startMs))throw new Error('Warm-up overlaps measurement');
  if(all.length!==run.requestedTps*run.durationSeconds)throw new Error('Exact request accounting mismatch');
  const cohort=all.filter(r=>r.startOffsetMs>=0&&r.startOffsetMs<duration);
  const valid=cohort.filter(r=>r.validationCode===0);
  const observed=valid.filter(r=>r.clientStatus==='success');
  const inWindow=observed.filter(r=>r.finishOffsetMs<duration);
  const duringDrain=observed.filter(r=>r.finishOffsetMs>=duration);
  const last=Math.max(duration,...all.map(r=>r.finishOffsetMs));
  const cpuSamples=samples.filter(s=>s.sampleMs>=clock.startMs&&s.sampleMs<clock.startMs+duration);
  const resources={};
  for(const component of [...new Set(samples.map(s=>s.component))]){
    const list=cpuSamples.filter(s=>s.component===component&&!s.error);
    const cpu=list.filter(s=>Number.isFinite(s.cpuPercent)&&s.sampleIntervalMs>0);
    const weight=cpu.reduce((s,v)=>s+v.sampleIntervalMs,0);
    resources[component]={samples:list.length,errorSamples:cpuSamples.filter(s=>s.component===component&&s.error).length,meanCpuPercent:weight?cpu.reduce((s,v)=>s+v.cpuPercent*v.sampleIntervalMs,0)/weight:null,peakCpuPercent:cpu.length?Math.max(...cpu.map(s=>s.cpuPercent)):null,sampledPeakRamMiB:list.length?Math.max(...list.map(s=>s.memoryBytes))/1048576:null,sampledPeakWorkingSetMiB:list.some(s=>s.workingSetBytes!==undefined)?Math.max(...list.map(s=>s.workingSetBytes||0))/1048576:null};
  }
  return {runId:run.id,requestedTps:run.requestedTps,repetition:run.repetition,measurementSeconds:run.durationSeconds,warmupSuccessful:8,warmupDistinctUsers:8,scheduled:run.requestedTps*run.durationSeconds,submittedTotal:all.length,submittedWithinWindow:cohort.length,lateSubmissions:all.length-cohort.length,validTotal:all.filter(r=>r.validationCode===0).length,validCohort:valid.length,confirmedWithinWindow:inWindow.length,validDuringDrain:duringDrain.length,validWithoutSuccessfulReceipt:valid.length-observed.length,failedOrUnconfirmed:all.filter(r=>r.validationCode!==0).length,clientFailures:all.filter(r=>r.clientStatus!=='success').length,submittedTps:cohort.length/run.durationSeconds,confirmedWithinWindowTps:inWindow.length/run.durationSeconds,validCohortTps:valid.length/run.durationSeconds,drainAdjustedTps:valid.length/(last/1000),drainSeconds:Math.max(0,(last-duration)/1000),successRate:all.filter(r=>r.validationCode===0).length/all.length,meanLatencyMs:mean(observed.map(r=>r.latencyMs)),medianLatencyMs:median(observed.map(r=>r.latencyMs)),p95LatencyMs:quantile(observed.map(r=>r.latencyMs),.95),meanPacingLagMs:mean(all.map(r=>r.startOffsetMs-r.scheduledOffsetMs)),p95PacingLagMs:quantile(all.map(r=>r.startOffsetMs-r.scheduledOffsetMs),.95),windowStartMs:clock.startMs,windowEndMs:clock.startMs+duration,resources};
}
function aggregate(runs){
  return [...new Set(runs.map(r=>r.requestedTps))].sort((a,b)=>a-b).map(requestedTps=>{
    const group=runs.filter(r=>r.requestedTps===requestedTps),out={requestedTps,repetitions:group.length};
    for(const key of ['submittedTps','confirmedWithinWindowTps','validCohortTps','drainAdjustedTps','meanLatencyMs','medianLatencyMs','p95LatencyMs','successRate','validDuringDrain','lateSubmissions']){
      const values=group.map(r=>r[key]);out[key+'Mean']=mean(values);out[key+'Sd']=sd(values);out[key+'Min']=Math.min(...values);out[key+'Max']=Math.max(...values);
    }
    for(const key of ['scheduled','submittedTotal','submittedWithinWindow','validTotal','confirmedWithinWindow','validDuringDrain','failedOrUnconfirmed','lateSubmissions'])out[key+'Sum']=group.reduce((s,r)=>s+r[key],0);
    return out;
  });
}
module.exports={formalMetrics,aggregate,median,sd,csv};
