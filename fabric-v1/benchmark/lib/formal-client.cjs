'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const grpc=require('@grpc/grpc-js');
const {connect,hash,signers}=require('@hyperledger/fabric-gateway');
const {FABRIC,cmd,writeJSON}=require('./common.cjs');
async function openCredential(profile) {
  const tls=fs.readFileSync(path.join(FABRIC,'.runtime/crypto/peerOrganizations/org1.g10.example.com/peers/peer0.org1.g10.example.com/tls/ca.crt'));
  const client=new grpc.Client('localhost:17051',grpc.credentials.createSsl(tls),{'grpc.ssl_target_name_override':'peer0.org1.g10.example.com'});
  const gateway=connect({client,identity:{mspId:'Org1MSP',credentials:fs.readFileSync(profile.certificate)},signer:signers.newPrivateKeySigner(crypto.createPrivateKey(fs.readFileSync(profile.privateKey))),hash:hash.sha256,evaluateOptions:()=>({deadline:Date.now()+15000}),endorseOptions:()=>({deadline:Date.now()+60000}),submitOptions:()=>({deadline:Date.now()+60000}),commitStatusOptions:()=>({deadline:Date.now()+60000})});
  const contract=gateway.getNetwork('assetlending').getContract('assetlending','AssetLending');
  return {async identity(){return JSON.parse(Buffer.from(await contract.evaluateTransaction('getIdentity')).toString()).id;},close(){gateway.close();client.close();}};
}
async function issueWarmupIdentities(runtime, sessionId, admin) {
  const ca=path.join(FABRIC,'.runtime/crypto/peerOrganizations/org1.g10.example.com/ca');
  const key=path.join(ca,'priv_sk'), certificate=path.join(ca,'ca.org1.g10.example.com-cert.pem');
  const directory=path.join(runtime,'identities');fs.mkdirSync(directory);
  const profiles=[];
  for(let index=0;index<8;index++){
    const name='warmup'+String(index+1).padStart(2,'0'), dir=path.join(directory,name);fs.mkdirSync(dir,{mode:0o700});
    const privateKey=path.join(dir,'private.key'), csr=path.join(dir,'request.csr'), cert=path.join(dir,'client.pem');
    cmd('openssl',['genpkey','-algorithm','EC','-pkeyopt','ec_paramgen_curve:P-256','-out',privateKey],{stdio:['ignore','pipe','pipe']});fs.chmodSync(privateKey,0o600);
    cmd('openssl',['req','-new','-key',privateKey,'-out',csr,'-subj','/C=US/O=org1.g10.example.com/OU=client/CN='+sessionId+'-'+name],{stdio:['ignore','pipe','pipe']});
    const extensions=path.join(dir,'extensions.conf');
    fs.writeFileSync(extensions,'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n');
    cmd('openssl',['x509','-req','-in',csr,'-CA',certificate,'-CAkey',key,'-set_serial','0x'+crypto.randomBytes(16).toString('hex'),'-days','30','-sha256','-extfile',extensions,'-out',cert],{stdio:['ignore','pipe','pipe']});
    cmd('openssl',['verify','-CAfile',certificate,cert],{stdio:['ignore','pipe','pipe']});
    const profile={name,privateKey,certificate:cert,code:'DEMO-BENCH-'+name.toUpperCase()};
    const client=await openCredential(profile);
    try{profile.identity=await client.identity();}finally{client.close();}
    const digest='0x'+crypto.createHash('sha256').update(profile.code).digest('hex');
    const receipt=await admin.submit('setAuthorization',profile.identity,digest);
    if(!receipt.successful)throw new Error('Benchmark identity authorization failed');
    profiles.push(profile);
  }
  writeJSON(path.join(runtime,'warmup-profiles.json'),profiles);
  return profiles;
}
module.exports={issueWarmupIdentities,openCredential};
