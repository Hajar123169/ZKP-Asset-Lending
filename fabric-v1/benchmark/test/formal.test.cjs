'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {formalMetrics,aggregate,median}=require('../lib/formal-metrics.cjs');
test('formal metrics distinguish in-window commits, drain, median, and late submissions',()=>{
 const run={id:'synthetic-unit-test-only',requestedTps:2,repetition:1,durationSeconds:3};
 const warm=Array.from({length:8},(_,i)=>({phase:'warmup',identity:'u'+i,validationCode:0,clientStatus:'success',finishMs:900}));
 const measured=Array.from({length:6},(_,i)=>({phase:'measure',identity:'hajar',startOffsetMs:i*500,scheduledOffsetMs:i*500,finishOffsetMs:i*500+750,clientStatus:'success',validationCode:0,latencyMs:750,startMs:1000+i*500,finishMs:1750+i*500}));
 const result=formalMetrics(run,{startMs:1000},[...warm,...measured],[]);
 assert.equal(result.submittedTotal,6);assert.equal(result.confirmedWithinWindow,5);assert.equal(result.validDuringDrain,1);
 assert.equal(result.submittedTps,2);assert.equal(result.confirmedWithinWindowTps,5/3);assert.equal(result.medianLatencyMs,750);
 assert.equal(result.drainSeconds,.25);assert.equal(result.drainAdjustedTps,6/3.25);assert.equal(result.successRate,1);
 assert.throws(()=>formalMetrics(run,{startMs:1000},[...warm.slice(1),...measured],[]),/Warm-up/);
 const late=measured.map((r,i)=>i===5?{...r,startOffsetMs:3001,finishOffsetMs:3751}:r);
 assert.equal(formalMetrics(run,{startMs:1000},[...warm,...late],[]).lateSubmissions,1);
});
test('median uses midpoint and aggregate variability uses actual between-repetition samples',()=>{
 assert.equal(median([1,9,3,5]),4);assert.equal(median([9,3,1]),3);
 const base={requestedTps:1,submittedTps:1,confirmedWithinWindowTps:.9,validCohortTps:1,drainAdjustedTps:.99,medianLatencyMs:10,p95LatencyMs:20,successRate:1,validDuringDrain:1,lateSubmissions:0,scheduled:60,submittedTotal:60,submittedWithinWindow:60,validTotal:60,confirmedWithinWindow:59,failedOrUnconfirmed:0};
 const a=aggregate([{...base,meanLatencyMs:10},{...base,meanLatencyMs:20},{...base,meanLatencyMs:30}])[0];
 assert.equal(a.repetitions,3);assert.equal(a.meanLatencyMsMean,20);assert.equal(a.meanLatencyMsSd,10);assert.equal(a.submittedTotalSum,180);
});
test('approved shared theoretical total equals 16380 and warm-up count is 120',()=>{
 const p=require('../formal-protocol.json');assert.equal(p.requestedTps.reduce((s,t)=>s+t,0)*p.durationSeconds*p.repetitions,16380);assert.equal(p.warmupTransactions*p.repetitions*p.requestedTps.length,120);assert.equal(p.warmupDistinctUsers,8);
});
