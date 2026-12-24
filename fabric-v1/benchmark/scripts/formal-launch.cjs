'use strict';
const fs=require('node:fs'),path=require('node:path');
const {ROOT,REPO,FABRIC,guard,cmd,sha}=require('../lib/common.cjs');
guard();
const lock=path.join(ROOT,'.runtime/benchmark.lock');
if(fs.existsSync(lock))throw new Error('Another benchmark holds the lock; inspect its PID before proceeding.');
fs.mkdirSync(path.join(ROOT,'.runtime/guards'),{recursive:true});
const files=new Set(cmd('git',['ls-files','-z']).split('\0').filter(Boolean).map(p=>path.join(REPO,p)));
function addTree(directory){if(!fs.existsSync(directory))return;for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const f=path.join(directory,entry.name);if(entry.isDirectory())addTree(f);else if(entry.isFile())files.add(f);}}
addTree(path.join(ROOT,'results'));addTree(path.join(FABRIC,'.runtime/crypto'));
const manifest=Object.fromEntries([...files].filter(f=>fs.existsSync(f)).map(f=>[path.relative(REPO,f),sha(f)]));
const content=JSON.stringify(manifest,null,2)+'\n';
fs.writeFileSync(path.join(ROOT,'.runtime/guards/preservation-'+Date.now()+'.json'),content,{flag:'wx'});
// This current-launch guard is runtime-only; each session also stores its own immutable copy.
fs.writeFileSync(path.join(ROOT,'.runtime/formal-initial-preservation.json'),content);
require('./formal.cjs');
