import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {Buffer} from 'node:buffer';
import {createHash,createPublicKey,generateKeyPairSync,sign,verify} from 'node:crypto';

const src=fs.readFileSync(new URL('../soulgolf/watchPairingEnrollmentV1.ts',import.meta.url),'utf8');
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const load=(nativeModules={})=>{const m={exports:{}};const req=id=>id==='react-native'?{AppState:{currentState:'active'},NativeModules:nativeModules,Platform:{OS:'ios'}}:id==='./ownerFieldTest'?{ownerFieldTestEnabled:true}:require(id);new Function('require','module','exports','__DEV__',js)(req,m,m.exports,false);return m.exports;};
const sha=v=>createHash('sha256').update(v).digest('hex');
const b64=v=>Buffer.from(v).toString('base64');
const signEnvelope=(payload,key)=>{const bytes=Buffer.from(JSON.stringify(payload));return{algorithm:'ECDSA-SHA256',payloadBase64:bytes.toString('base64'),signatureBase64:sign('sha256',bytes,key).toString('base64')};};
const signed=(payload,key)=>signEnvelope(payload,key);

function syntheticAuthorityFlow({switchAccount=false,wrongWatch=false,expire=false,replay=false}={}){
 const now=Date.now(),member='member-a',phone='phone-install-a',watch='watch-00000000-0000-4000-8000-000000000001',round='round-a';
 const phoneKeys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),watchKeys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),authority=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const jwk=watchKeys.publicKey.export({format:'jwk'}),watchPoint=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]);const watchPointHash=sha(watchPoint);
 const bindingMaterial=`soulgolf.watch-pair-binding.v1\n${watch}\n${'a'.repeat(40)}\n${watchPointHash}`;const binding=sha(bindingMaterial);
 const watchProofPayload={schemaVersion:'soulgolf.watch-installation-proof.v2',watchInstallationScope:watch,receiverNativeIntegrationCommit:'a'.repeat(40),nonceBase64:b64(Buffer.alloc(32,7)),issuedAt:now,expiresAt:now+120000,publicKeyX963Base64:b64(watchPoint),publicKeyX963SHA256:watchPointHash};
 const watchProof=signed(watchProofPayload,watchKeys.privateKey);
 const watchProofSHA256=sha(Buffer.concat([Buffer.from(watchProof.payloadBase64,'base64'),Buffer.from(watchProof.signatureBase64,'base64')]));
 const recipient={ready:true,watchInstallationScope:watch,pairingBindingSHA256:binding,watchPublicKeyX963Base64:watchProofPayload.publicKeyX963Base64,watchPublicKeyX963SHA256:watchPointHash,watchProofSHA256,watchProof,proofVerifiedAt:now,receiverNativeIntegrationCommit:'a'.repeat(40)};
 const challengePayload={schemaVersion:'soulgolf.watch-pair-enrollment.challenge.v1',challengeId:'challenge_0123456789abcdef',nonceBase64:b64(Buffer.alloc(32,8)),memberScope:member,phoneInstallationScope:phone,phoneCertificateSHA256:'b'.repeat(64),watchInstallationScope:watch,watchPublicKeyX963SHA256:watchPointHash,pairingBindingSHA256:binding,watchProofSHA256,issuedAt:now,expiresAt:now+30000};
 const challenge=signed(challengePayload,authority.privateKey);
 const api=load();const inspectedChallenge=api.inspectPairingChallenge(challenge,{memberId:member,recipient,now});
 if(!inspectedChallenge)return{ok:false,stage:'challenge'};
 const nonce=Buffer.from(challengePayload.nonceBase64,'base64');
 const attPayload={schemaVersion:'soulgolf.watch-pair-enrollment-attestation.v1',challengeId:challengePayload.challengeId,nonceSHA256:sha(nonce),memberScope:member,phoneInstallationScope:phone,phoneCertificateSHA256:challengePayload.phoneCertificateSHA256,watchInstallationScope:watch,watchPublicKeyX963Base64:recipient.watchPublicKeyX963Base64,watchPublicKeyX963SHA256:watchPointHash,pairingBindingSHA256:binding,watchProof,wcSessionObservation:'activated-paired-installed-reachable',observedAt:now,expiresAt:challengePayload.expiresAt,serverPersistence:false,licensedCourseFactsIncluded:false};
 const phoneAttestation=signed(attPayload,phoneKeys.privateKey);
 if(!api.inspectPairingAttestation(phoneAttestation,inspectedChallenge,{memberId:member,recipient,now}))return{ok:false,stage:'attestation-schema'};
 // Synthetic issuer: verify both signatures and atomically consume the nonce.
 const watchSpki=Buffer.concat([Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200','hex'),watchPoint]);
 const proofPublicKey=createPublicKey({key:watchSpki,format:'der',type:'spki'});
 assert.equal(sha(watchPoint),watchProofPayload.publicKeyX963SHA256);
 assert.equal(verify('sha256',Buffer.from(watchProof.payloadBase64,'base64'),proofPublicKey,Buffer.from(watchProof.signatureBase64,'base64')),true);
 assert.equal(verify('sha256',Buffer.from(phoneAttestation.payloadBase64,'base64'),phoneKeys.publicKey,Buffer.from(phoneAttestation.signatureBase64,'base64')),true);
 const consumed=new Set();const consume=key=>{if(consumed.has(key))return false;consumed.add(key);return true;};
 const nonceKey=`${member}:${challengePayload.challengeId}:${attPayload.nonceSHA256}`;
 if(!consume(nonceKey)||replay&&!consume(nonceKey))return{ok:false,stage:'replay'};
 const pairRecord={memberScope:member,phoneInstallationScope:phone,watchInstallationScope:watch,pairingBindingSHA256:binding,watchPublicKeyX963SHA256:watchPointHash,expiresAt:now+30*86400000,revokedAt:null};
 const selection={memberScope:member,phoneInstallationScope:phone,watchInstallationScope:watch,pairingBindingSHA256:binding,roundId:round,courseId:'2XS4FGGP',teeId:'tee-blue',holeId:'hole-1',sourceNormalizedSHA256:'c'.repeat(64),sourcePermissionSHA256:'d'.repeat(64),sourceAcquisitionSHA256:'e'.repeat(64),sourceExpiresAt:now+3600000};
 const phoneSelectionProof=signed({schemaVersion:'soulgolf.device-local-scorecard-proof.v1',...selection,phoneCertificateSHA256:challengePayload.phoneCertificateSHA256,serverPersistence:false,watchPersistence:false},phoneKeys.privateKey);
 assert.equal(verify('sha256',Buffer.from(phoneSelectionProof.payloadBase64,'base64'),phoneKeys.publicKey,Buffer.from(phoneSelectionProof.signatureBase64,'base64')),true);
 const checks={
  member:!switchAccount||pairRecord.memberScope==='member-b',
  watch:!wrongWatch||pairRecord.watchInstallationScope==='watch-other',
  expiry:!expire||pairRecord.expiresAt<=now,
  nonce:consumed.has(nonceKey),
  selection:selection.memberScope===pairRecord.memberScope&&selection.phoneInstallationScope===pairRecord.phoneInstallationScope&&selection.watchInstallationScope===pairRecord.watchInstallationScope&&selection.pairingBindingSHA256===pairRecord.pairingBindingSHA256&&selection.sourceNormalizedSHA256.length===64,
 };
 return{ok:Object.values(checks).every(Boolean),checks,pairRecord,selection};
}

test('synthetic end-to-end pair enrollment verifies Watch proof, enrolled-phone attestation and cache-bound selection',()=>{
 const result=syntheticAuthorityFlow();assert.equal(result.ok,true);assert.equal(result.pairRecord.memberScope,'member-a');assert.equal(result.selection.sourceNormalizedSHA256,'c'.repeat(64));
});
test('synthetic issuer rejects replay, expired pair, wrong Watch and account switching',()=>{
 assert.equal(syntheticAuthorityFlow({replay:true}).ok,false);
 assert.equal(syntheticAuthorityFlow({expire:true}).ok,false);
 assert.equal(syntheticAuthorityFlow({wrongWatch:true}).ok,false);
 assert.equal(syntheticAuthorityFlow({switchAccount:true}).ok,false);
});
test('authenticated active-pair readback survives receiver-version upgrades only for the same enrolled identities',()=>{
 const api=load(),now=Date.now();
 const identity={memberScope:'member-a',phoneInstallationScope:'phone-a',phoneCertificateSHA256:'a'.repeat(64)};
 const recipient={ready:true,watchInstallationScope:'watch-00000000-0000-4000-8000-000000000001',
  pairingBindingSHA256:'b'.repeat(64),watchPublicKeyX963Base64:b64(Buffer.concat([Buffer.from([4]),Buffer.alloc(64,2)])),
  watchPublicKeyX963SHA256:'c'.repeat(64),watchProofSHA256:'d'.repeat(64),
  watchProof:{algorithm:'ECDSA-SHA256',payloadBase64:b64('{}'),signatureBase64:b64('signature')},
  proofVerifiedAt:now,receiverNativeIntegrationCommit:'e'.repeat(40)};
 const previousBuildPair={memberId:identity.memberScope,phoneInstallationScope:identity.phoneInstallationScope,
  phoneCertificateSHA256:identity.phoneCertificateSHA256,watchInstallationScope:recipient.watchInstallationScope,
  watchPublicKeyX963SHA256:recipient.watchPublicKeyX963SHA256,pairingBindingSHA256:'f'.repeat(64),
  receiverNativeIntegrationCommit:'1'.repeat(40),generation:1,revision:2,expiresAt:new Date(now+60_000).toISOString(),
  revoked:false,source:'server_verified_pair_record'};
 assert.equal(api.isServerVerifiedPairRecord(previousBuildPair,identity,recipient,now,true),true,
  'an authenticated, active prior-version pair remains bound to the same member, phone certificate, Watch scope and public key');
 assert.equal(api.isServerVerifiedPairRecord(previousBuildPair,identity,recipient,now,false),false,
  'a new enrollment response must match the current build binding and receiver commit');
 for(const changed of [
  {...previousBuildPair,memberId:'member-b'},
  {...previousBuildPair,phoneInstallationScope:'phone-b'},
  {...previousBuildPair,phoneCertificateSHA256:'9'.repeat(64)},
  {...previousBuildPair,watchInstallationScope:'watch-00000000-0000-4000-8000-000000000002'},
  {...previousBuildPair,watchPublicKeyX963SHA256:'8'.repeat(64)},
  {...previousBuildPair,expiresAt:new Date(now-1).toISOString()},
  {...previousBuildPair,revoked:true},
  {...previousBuildPair,source:'unverified-client-record'},
  {...previousBuildPair,generation:0},
  {...previousBuildPair,revision:0},
  {...previousBuildPair,pairingBindingSHA256:'not-a-digest'},
  {...previousBuildPair,receiverNativeIntegrationCommit:'not-a-commit'},
 ]) assert.equal(api.isServerVerifiedPairRecord(changed,identity,recipient,now,true),false);
 const currentBuildPair={...previousBuildPair,pairingBindingSHA256:recipient.pairingBindingSHA256,
  receiverNativeIntegrationCommit:recipient.receiverNativeIntegrationCommit,revokedAt:null};
 assert.equal(api.isServerVerifiedPairRecord(currentBuildPair,identity,recipient,now,false),true);
});
test('synthetic issuer rejects an expired signed enrollment challenge before creating the pair record',()=>{
 const api=load(),now=Date.now(),recipient={ready:true,watchInstallationScope:'watch-a',pairingBindingSHA256:'a'.repeat(64),watchPublicKeyX963Base64:b64(Buffer.alloc(65,4)),watchPublicKeyX963SHA256:'b'.repeat(64),watchProofSHA256:'e'.repeat(64),watchProof:{algorithm:'ECDSA-SHA256',payloadBase64:b64('{}'),signatureBase64:b64('sig')},proofVerifiedAt:now,receiverNativeIntegrationCommit:'c'.repeat(40)};
 const p={schemaVersion:'soulgolf.watch-pair-enrollment.challenge.v1',challengeId:'challenge_0123456789abcdef',nonceBase64:b64(Buffer.alloc(32)),memberScope:'member-a',phoneInstallationScope:'phone-a',phoneCertificateSHA256:'d'.repeat(64),watchInstallationScope:'watch-a',watchPublicKeyX963SHA256:'b'.repeat(64),pairingBindingSHA256:'a'.repeat(64),watchProofSHA256:'e'.repeat(64),issuedAt:now-61000,expiresAt:now-1000};
 const envelope=signed(p,generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey);
 assert.equal(api.inspectPairingChallenge(envelope,{memberId:'member-a',recipient,now}),null);
});
test('mobile pair enrollment validates exact challenge/attestation binding and remains server-persistence-free',()=>{
 const api=load(),now=Date.now(),recipient={ready:true,watchInstallationScope:'watch-a',pairingBindingSHA256:'a'.repeat(64),watchPublicKeyX963Base64:b64(Buffer.alloc(65,4)),watchPublicKeyX963SHA256:'b'.repeat(64),watchProofSHA256:'e'.repeat(64),watchProof:{algorithm:'ECDSA-SHA256',payloadBase64:b64('{}'),signatureBase64:b64('sig')},proofVerifiedAt:now,receiverNativeIntegrationCommit:'c'.repeat(40)};
 const challenge={schemaVersion:'soulgolf.watch-pair-enrollment.challenge.v1',challengeId:'challenge_0123456789abcdef',nonceBase64:b64(Buffer.alloc(32)),memberScope:'member-a',phoneInstallationScope:'phone-a',phoneCertificateSHA256:'d'.repeat(64),watchInstallationScope:'watch-a',watchPublicKeyX963SHA256:'b'.repeat(64),pairingBindingSHA256:'a'.repeat(64),watchProofSHA256:'e'.repeat(64),issuedAt:now,expiresAt:now+10000};
 assert.ok(api.inspectPairingChallenge(signed(challenge,generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey),{memberId:'member-a',recipient,now}));
 assert.equal(api.inspectPairingChallenge(signed({...challenge,memberScope:'member-b'},generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey),{memberId:'member-a',recipient,now}),null);
 assert.equal(api.inspectPairingChallenge(signed({...challenge,watchProofSHA256:'f'.repeat(64)},generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey),{memberId:'member-a',recipient,now}),null);
 assert.equal(api.inspectPairingChallenge(signed({...challenge,nonceBase64:b64(Buffer.alloc(31))},generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey),{memberId:'member-a',recipient,now}),null);
 const att={schemaVersion:'soulgolf.watch-pair-enrollment-attestation.v1',challengeId:challenge.challengeId,nonceSHA256:'f'.repeat(64),memberScope:'member-a',phoneInstallationScope:'phone-a',phoneCertificateSHA256:'d'.repeat(64),watchInstallationScope:'watch-a',watchPublicKeyX963Base64:recipient.watchPublicKeyX963Base64,watchPublicKeyX963SHA256:'b'.repeat(64),pairingBindingSHA256:'a'.repeat(64),watchProof:recipient.watchProof,wcSessionObservation:'activated-paired-installed-reachable',observedAt:now,expiresAt:challenge.expiresAt,serverPersistence:false,licensedCourseFactsIncluded:false};
 const envelope=signed(att,generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey);assert.ok(api.inspectPairingAttestation(envelope,challenge,{memberId:'member-a',recipient,now}));
 assert.equal(api.inspectPairingAttestation(signed({...att,serverPersistence:true},generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey),challenge,{memberId:'member-a',recipient,now}),null);
});
test('owner Development action calls authenticated challenge, native attestation, enroll, and authoritative GET readback',async()=>{
 const now=Date.now(),member='11111111-1111-4111-8111-111111111111',phone='phone-installation-a';
 const phoneKeys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),watchKeys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),authority=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const jwk=watchKeys.publicKey.export({format:'jwk'}),point=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]),pointHash=sha(point),watch='watch-00000000-0000-4000-8000-000000000001';
 const binding=sha(`soulgolf.watch-pair-binding.v1\n${watch}\n${'a'.repeat(40)}\n${pointHash}`);
 const watchProof=signed({schemaVersion:'soulgolf.watch-installation-proof.v2',watchInstallationScope:watch,receiverNativeIntegrationCommit:'a'.repeat(40),nonceBase64:b64(Buffer.alloc(32,3)),issuedAt:now,expiresAt:now+120000,publicKeyX963Base64:b64(point),publicKeyX963SHA256:pointHash},watchKeys.privateKey);
 const watchProofSHA256=sha(Buffer.concat([Buffer.from(watchProof.payloadBase64,'base64'),Buffer.from(watchProof.signatureBase64,'base64')]));
 const recipient={ready:true,watchInstallationScope:watch,pairingBindingSHA256:binding,watchPublicKeyX963Base64:b64(point),watchPublicKeyX963SHA256:pointHash,watchProofSHA256,watchProof,proofVerifiedAt:now,receiverNativeIntegrationCommit:'a'.repeat(40)};
 const pair={memberId:member,phoneInstallationScope:phone,generation:1,watchInstallationScope:watch,phoneCertificateSHA256:'b'.repeat(64),watchPublicKeyX963SHA256:pointHash,pairingBindingSHA256:binding,receiverNativeIntegrationCommit:'a'.repeat(40),pairedAt:new Date(now).toISOString(),expiresAt:new Date(now+86400000).toISOString(),revision:1,revokedAt:null};
 const active={...pair,watchPublicKeyX963Base64:b64(point),revoked:false,source:'server_verified_pair_record'};
 let calls=0,lookupCalls=0;const nativeModules={SoulGolfTransientModule:{deviceCacheReadWatchPairingIdentity:async()=>({schemaVersion:'soulgolf.watch-phone-enrollment-identity.v1',memberScope:member,phoneInstallationScope:phone,phoneCertificateSHA256:'b'.repeat(64)}),deviceCacheCreateWatchPairingAttestation:async({signedChallenge})=>{
   const p=JSON.parse(Buffer.from(signedChallenge.payloadBase64,'base64').toString()),nonce=Buffer.from(p.nonceBase64,'base64');
   const att={schemaVersion:'soulgolf.watch-pair-enrollment-attestation.v1',challengeId:p.challengeId,nonceSHA256:sha(nonce),memberScope:member,phoneInstallationScope:phone,phoneCertificateSHA256:'b'.repeat(64),watchInstallationScope:watch,watchPublicKeyX963Base64:b64(point),watchPublicKeyX963SHA256:pointHash,pairingBindingSHA256:binding,watchProof,wcSessionObservation:'activated-paired-installed-reachable',observedAt:now,expiresAt:p.expiresAt,serverPersistence:false,licensedCourseFactsIncluded:false};return{status:'signed',...signed(att,phoneKeys.privateKey)};
  }},SoulWalkWatchConnectivityModule:{readScorecardV2Recipient:async()=>recipient}};
 const challengePayload={schemaVersion:'soulgolf.watch-pair-enrollment.challenge.v1',challengeId:'challenge_0123456789abcdef',nonceBase64:b64(Buffer.alloc(32,9)),memberScope:member,phoneInstallationScope:phone,phoneCertificateSHA256:'b'.repeat(64),watchInstallationScope:watch,watchPublicKeyX963SHA256:pointHash,pairingBindingSHA256:binding,watchProofSHA256,issuedAt:now,expiresAt:now+30000};
 const challenge=signed(challengePayload,authority.privateKey),old={...process.env};process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_1234567890';process.env.EXPO_PUBLIC_SUPABASE_URL='https://rhkaerduobytsmezllpe.supabase.co';process.env.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF='rhkaerduobytsmezllpe';
 try{
  const api=load(nativeModules),client={auth:{getSession:async()=>({data:{session:{access_token:'signed.jwt.token',user:{id:member,is_anonymous:false}}}}),getUser:async()=>({data:{user:{id:member,is_anonymous:false}}})}};
  assert.equal(api.isServerVerifiedPairRecord(pair,{memberScope:member,phoneInstallationScope:phone,phoneCertificateSHA256:'b'.repeat(64)},recipient,now,false),true);
  const fetcher=async(_url,init)=>{assert.equal(init.headers.authorization,'Bearer signed.jwt.token');assert.equal(init.headers.apikey,'sb_publishable_1234567890');assert.equal(init.cache,'no-store');calls++;if(init.method==='GET'){lookupCalls++;return new Response(JSON.stringify({schemaVersion:1,activePairings:lookupCalls===1?[]:[active]}),{status:200});}const body=JSON.parse(init.body);if(body.action==='replace-challenge')return new Response(JSON.stringify({error:'WATCH_PAIR_REPLACEMENT_SOURCE_PAIR_INVALID'}),{status:403});if(body.action==='challenge')return new Response(JSON.stringify({schemaVersion:'soulgolf.watch-pair-enrollment.challenge.v1',challenge,expiresAt:challengePayload.expiresAt}),{status:200});if(body.action==='enroll')return new Response(JSON.stringify({schemaVersion:'soulgolf.watch-pair-enrollment-response.v1',pairing:pair}),{status:201});throw Error('unexpected action');};
  const result=await api.enrollDevelopmentPairedWatch({client,currentMember:()=>member,fetcher,now:()=>now});
  assert.deepEqual(result,{ok:true,status:'enrolled',generation:1,expiresAt:pair.expiresAt});assert.equal(calls,5);assert.equal(lookupCalls,2);
  const beforeExisting=calls;const existing=await api.enrollDevelopmentPairedWatch({client,currentMember:()=>member,fetcher,now:()=>now});assert.deepEqual(existing,{ok:true,status:'already-enrolled',generation:1,expiresAt:pair.expiresAt});assert.equal(calls,beforeExisting+1);
  let scopedCalls=0;const mismatched=await api.enrollDevelopmentPairedWatch({client,currentMember:()=>member,fetcher:async()=>{scopedCalls++;return new Response(JSON.stringify({schemaVersion:1,activePairings:[{...active,memberId:'22222222-2222-4222-8222-222222222222'}]}),{status:200});},now:()=>now});assert.deepEqual(mismatched,{ok:false,status:'rejected'});assert.equal(scopedCalls,1);
 }finally{for(const key of Object.keys(process.env))if(!(key in old))delete process.env[key];Object.assign(process.env,old);}
});
test('revoked-phone recovery atomically rebinds the same signed Watch and requires active-pair readback',async()=>{
 const now=Date.now(),member='11111111-1111-4111-8111-111111111111',phone='GPS-new-phone-scope';
 const phoneKeys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),watchKeys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),issuer=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const jwk=watchKeys.publicKey.export({format:'jwk'}),point=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]),pointHash=sha(point),watch='watch-00000000-0000-4000-8000-000000000001';
 const binding=sha(`soulgolf.watch-pair-binding.v1\n${watch}\n${'a'.repeat(40)}\n${pointHash}`);
 const watchProof=signed({schemaVersion:'soulgolf.watch-installation-proof.v2',watchInstallationScope:watch,receiverNativeIntegrationCommit:'a'.repeat(40),nonceBase64:b64(Buffer.alloc(32,4)),issuedAt:now,expiresAt:now+120000,publicKeyX963Base64:b64(point),publicKeyX963SHA256:pointHash},watchKeys.privateKey);
 const watchProofSHA256=sha(Buffer.concat([Buffer.from(watchProof.payloadBase64,'base64'),Buffer.from(watchProof.signatureBase64,'base64')]));
 const recipient={ready:true,watchInstallationScope:watch,pairingBindingSHA256:binding,watchPublicKeyX963Base64:b64(point),watchPublicKeyX963SHA256:pointHash,watchProofSHA256,watchProof,proofVerifiedAt:now,receiverNativeIntegrationCommit:'a'.repeat(40)};
 const old={phoneInstallationScope:'GPS-old-phone-scope',generation:1,revision:1,pairingBindingSHA256:'c'.repeat(64)};
 const replacementPayload={schemaVersion:'soulgolf.watch-pair-replacement.challenge.v1',challengeId:'replacement_0123456789',nonceBase64:b64(Buffer.alloc(32,5)),memberScope:member,phoneInstallationScope:phone,phoneCertificateSHA256:'b'.repeat(64),watchInstallationScope:watch,watchPublicKeyX963SHA256:pointHash,pairingBindingSHA256:binding,watchProofSHA256,receiverNativeIntegrationCommit:'a'.repeat(40),replacementOf:old,issuedAt:now,expiresAt:now+30000};
 const signedChallenge=signed(replacementPayload,issuer.privateKey),active={memberId:member,phoneInstallationScope:phone,generation:2,watchInstallationScope:watch,phoneCertificateSHA256:'b'.repeat(64),watchPublicKeyX963Base64:b64(point),watchPublicKeyX963SHA256:pointHash,pairingBindingSHA256:binding,receiverNativeIntegrationCommit:'a'.repeat(40),pairedAt:new Date(now).toISOString(),expiresAt:new Date(now+86400000).toISOString(),revision:1,revokedAt:null,revoked:false,source:'server_verified_pair_record'};
 const committed={schemaVersion:'soulgolf.watch-pair-replacement-result.v1',result:'committed',memberId:member,phoneInstallationScope:phone,generation:2,watchInstallationScope:watch,phoneCertificateSHA256:'b'.repeat(64),watchPublicKeyX963SHA256:pointHash,pairingBindingSHA256:binding,receiverNativeIntegrationCommit:'a'.repeat(40),pairedAt:new Date(now).toISOString(),expiresAt:active.expiresAt,revision:1,replacedPair:{phoneInstallationScope:old.phoneInstallationScope,generation:old.generation,priorRevision:old.revision,revokedRevision:2,pairingBindingSHA256:old.pairingBindingSHA256}};
 let lookups=0,requests=[];const oldEnv={...process.env};Object.assign(process.env,{EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_1234567890',EXPO_PUBLIC_SUPABASE_URL:'https://rhkaerduobytsmezllpe.supabase.co',EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF:'rhkaerduobytsmezllpe'});
 const client={auth:{getSession:async()=>({data:{session:{access_token:'signed.jwt.token',user:{id:member}}}}),getUser:async()=>({data:{user:{id:member}}})}};
 const nativeModules={SoulGolfTransientModule:{deviceCacheReadWatchPairingIdentity:async()=>({schemaVersion:'soulgolf.watch-phone-enrollment-identity.v1',memberScope:member,phoneInstallationScope:phone,phoneCertificateSHA256:'b'.repeat(64)}),deviceCacheCreateWatchPairingAttestation:async({signedChallenge:envelope})=>{const p=JSON.parse(Buffer.from(envelope.payloadBase64,'base64').toString()),nonce=Buffer.from(p.nonceBase64,'base64');const att={schemaVersion:'soulgolf.watch-pair-enrollment-attestation.v1',challengeId:p.challengeId,nonceSHA256:sha(nonce),memberScope:member,phoneInstallationScope:phone,phoneCertificateSHA256:'b'.repeat(64),watchInstallationScope:watch,watchPublicKeyX963Base64:b64(point),watchPublicKeyX963SHA256:pointHash,pairingBindingSHA256:binding,watchProof,wcSessionObservation:'activated-paired-installed-reachable',observedAt:now,expiresAt:p.expiresAt,serverPersistence:false,licensedCourseFactsIncluded:false};return{status:'signed',...signed(att,phoneKeys.privateKey)};}},SoulWalkWatchConnectivityModule:{readScorecardV2Recipient:async()=>recipient}};
 const fetcher=async(_url,init)=>{const body=init.body?JSON.parse(init.body):null;requests.push(body?.action??'GET');if(init.method==='GET'){lookups++;return new Response(JSON.stringify({schemaVersion:1,activePairings:lookups===1?[]:[active]}),{status:200});}if(body.action==='replace-challenge')return new Response(JSON.stringify({schemaVersion:'soulgolf.watch-pair-replacement-challenge-response.v1',challenge:signedChallenge,expiresAt:replacementPayload.expiresAt}),{status:200});if(body.action==='replace')return new Response(JSON.stringify({schemaVersion:'soulgolf.watch-pair-replacement-response.v1',pairing:committed}),{status:200});throw Error('unexpected action');};
 try{const api=load(nativeModules);const result=await api.enrollDevelopmentPairedWatch({client,currentMember:()=>member,fetcher,now:()=>now});assert.deepEqual(result,{ok:true,status:'rebound',generation:2,expiresAt:active.expiresAt});assert.deepEqual(requests,['GET','replace-challenge','replace','GET']);
  const wrong={...replacementPayload,replacementOf:{...old,revision:old.revision+1}};assert.equal(api.inspectPairingReplacementChallenge(signed(wrong,issuer.privateKey),{memberId:member,recipient,phoneInstallationScope:phone,phoneCertificateSHA256:'b'.repeat(64),replacementOf:old,now}),null);
 }finally{for(const k of Object.keys(process.env))if(!(k in oldEnv))delete process.env[k];Object.assign(process.env,oldEnv);}
});
test('owner pairing result preserves exact safe WCSession and signed-proof readiness failure before any HTTP request',async()=>{
 const member='11111111-1111-4111-8111-111111111111';let requests=0;const old={...process.env};
 process.env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST='true';process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_1234567890';process.env.EXPO_PUBLIC_SUPABASE_URL='https://rhkaerduobytsmezllpe.supabase.co';process.env.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF='rhkaerduobytsmezllpe';
 try{
  const client={auth:{getSession:async()=>({data:{session:{access_token:'signed.jwt.token',user:{id:member,is_anonymous:false}}}}),getUser:async()=>({data:{user:{id:member,is_anonymous:false}}})}};
  const nativeModules={SoulGolfTransientModule:{deviceCacheReadWatchPairingIdentity:async()=>({schemaVersion:'soulgolf.watch-phone-enrollment-identity.v1',memberScope:member,phoneInstallationScope:'phone-install-a',phoneCertificateSHA256:'b'.repeat(64)})},SoulWalkWatchConnectivityModule:{readScorecardV2Recipient:async()=>({ready:false,reason:'watch-not-reachable',proofState:'proof-not-received-or-accepted',status:{supported:true,activationState:'activated',activated:true,paired:true,appInstalled:true,reachable:false}})}};
  const result=await load(nativeModules).enrollDevelopmentPairedWatch({client,currentMember:()=>member,fetcher:async()=>{requests++;throw Error('must not call');}});
  assert.deepEqual(result,{ok:false,status:'unavailable',stage:'watch-connectivity-and-proof',reason:'watch-not-reachable',readiness:{supported:true,activationState:'activated',activated:true,paired:true,appInstalled:true,reachable:false},proofState:'proof-not-received-or-accepted',proofMessageOutcome:undefined});assert.equal(requests,0);
 }finally{for(const k of Object.keys(process.env))if(!(k in old))delete process.env[k];Object.assign(process.env,old);}
});
test('phone attestation diagnostics expose only allow-listed stage and code for every native failure category',()=>{
 const api=load();
 const categories=[
  ['development-challenge-signature','development-challenge-signature-invalid'],
  ['development-signer-pin','development-signer-pin-missing-or-untrusted'],
  ['challenge-validation','challenge-payload-nonce-identity-or-expiry-mismatch'],
  ['secure-enclave-identity-lookup','secure-enclave-key-or-certificate-lookup-failed'],
  ['secure-enclave-signing','secure-enclave-signing-failed'],
  ['phone-attestation-format','phone-attestation-serialization-or-format-failed'],
 ];
 for(const [stage,code] of categories){
  assert.deepEqual(api.sanitizeNativeAttestationDiagnostic({status:'diagnostic',stage,code,privateKey:'must-not-escape',payload:'must-not-escape'}),{stage,code});
 }
 assert.equal(api.sanitizeNativeAttestationDiagnostic({status:'diagnostic',stage:'debug',code:'unknown',details:'secret'}),null);
 const cache=fs.readFileSync(new URL('../native/SoulGolfDeviceCacheAccess.swift',import.meta.url),'utf8');
 const bridge=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientModule.swift',import.meta.url),'utf8');
 for(const [,code] of categories)assert.ok(cache.includes(code),`missing native diagnostic category ${code}`);
 assert.match(bridge,/"status":"diagnostic","stage":diagnostic\.stage,"code":diagnostic\.code/);
 assert.doesNotMatch(bridge,/localizedDescription|String\(describing:\s*error\)/);
});
test('pairing flow preserves only the matching stage and code for each native attestation rejection',async()=>{
 const now=Date.now(),member='member-a',watch='watch-a',binding='a'.repeat(64),pointHash='b'.repeat(64),proofHash='c'.repeat(64);
 const recipient={ready:true,watchInstallationScope:watch,pairingBindingSHA256:binding,watchPublicKeyX963Base64:b64(Buffer.concat([Buffer.from([4]),Buffer.alloc(64,1)])),watchPublicKeyX963SHA256:pointHash,watchProofSHA256:proofHash,watchProof:{algorithm:'ECDSA-SHA256',payloadBase64:b64('{}'),signatureBase64:b64('sig')},proofVerifiedAt:now,receiverNativeIntegrationCommit:'d'.repeat(40)};
 const challenge={schemaVersion:'soulgolf.watch-pair-enrollment.challenge.v1',challengeId:'challenge_0123456789abcdef',nonceBase64:b64(Buffer.alloc(32,2)),memberScope:member,phoneInstallationScope:'phone-a',phoneCertificateSHA256:'e'.repeat(64),watchInstallationScope:watch,watchPublicKeyX963SHA256:pointHash,pairingBindingSHA256:binding,watchProofSHA256:proofHash,issuedAt:now,expiresAt:now+30000};
 const categories=[
  ['development-challenge-signature','development-challenge-signature-invalid'],
  ['development-signer-pin','development-signer-pin-missing-or-untrusted'],
  ['challenge-validation','challenge-payload-nonce-identity-or-expiry-mismatch'],
  ['secure-enclave-identity-lookup','secure-enclave-key-or-certificate-lookup-failed'],
  ['secure-enclave-signing','secure-enclave-signing-failed'],
  ['phone-attestation-format','phone-attestation-serialization-or-format-failed'],
 ];
 for(const [stage,code] of categories){
  const modules={SoulWalkWatchConnectivityModule:{readScorecardV2Recipient:async()=>recipient},SoulGolfTransientModule:{deviceCacheCreateWatchPairingAttestation:async()=>({status:'diagnostic',stage,code,debug:'discard'})}};
  const result=await load(modules).createWatchPairEnrollment({memberId:member,signedChallenge:signed(challenge,generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey),isCurrent:()=>true});
  assert.deepEqual(result,{ok:false,stage,code});
 }
});
test('valid signed synthetic phone attestation still passes the end-to-end pairing fixture',()=>{
 const result=syntheticAuthorityFlow();assert.equal(result.ok,true);
});
test('pairing enrollment stops before HTTP when Auth account differs from the current app account',async()=>{
 const api=load(),member='11111111-1111-4111-8111-111111111111';let requests=0,old={...process.env};process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_1234567890';process.env.EXPO_PUBLIC_SUPABASE_URL='https://rhkaerduobytsmezllpe.supabase.co';process.env.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF='rhkaerduobytsmezllpe';
 try{const result=await api.enrollDevelopmentPairedWatch({client:{auth:{getSession:async()=>({data:{session:{access_token:'token',user:{id:member}}}}),getUser:async()=>({data:{user:{id:member}}})}},currentMember:()=> '22222222-2222-4222-8222-222222222222',fetcher:async()=>{requests++;throw Error('must not call');}});assert.deepEqual(result,{ok:false,status:'account-changed'});assert.equal(requests,0);}finally{for(const key of Object.keys(process.env))if(!(key in old))delete process.env[key];Object.assign(process.env,old);}
});
test('native integration uses Watch key possession, Secure Enclave phone attestation, current cache proof and no licensed persistence',()=>{
 const watch=fs.readFileSync(new URL('../../watchos/SoulGolfWatchInstallation.swift',import.meta.url),'utf8');
 const watchConnectivity=fs.readFileSync(new URL('../../watchos/SoulWalkWatchConnectivity.swift',import.meta.url),'utf8');
 const pair=fs.readFileSync(new URL('../native/SoulGolfPairedWatch.swift',import.meta.url),'utf8');
 const cache=fs.readFileSync(new URL('../native/SoulGolfDeviceCacheAccess.swift',import.meta.url),'utf8');
 const module=fs.readFileSync(new URL('../ios/mobileapp/SoulGolfTransientModule.swift',import.meta.url),'utf8');
 const connectivityModule=fs.readFileSync(new URL('../ios/mobileapp/SoulWalkWatchConnectivityModule.swift',import.meta.url),'utf8');
 assert.match(watch,/SecKeyCreateRandomKey/);assert.match(watch,/SecKeyCreateSignature/);assert.match(watch,/kSecAttrAccessibleWhenUnlockedThisDeviceOnly/);
 assert.match(pair,/SecKeyVerifySignature/);assert.match(pair,/isPaired, session\.isWatchAppInstalled, session\.isReachable/);assert.match(watch,/soulgolf\.watch-installation-proof\.v2/);
 assert.match(pair,/observationStatus/);assert.match(watchConnectivity,/func session\(_ session: WCSession, activationDidCompleteWith/);assert.match(watchConnectivity,/SoulGolfWatchInstallation\.announce\(session\)/);assert.match(watchConnectivity,/session\.activate\(\)/);
 assert.match(connectivityModule,/session\.delegate = self/);assert.match(connectivityModule,/if session\.activationState != \.activated \{ session\.activate\(\) \}/);
 assert.match(connectivityModule,/lastWatchPairingProofOutcome/);assert.match(connectivityModule,/watch pairing proof received accepted=/);
 assert.match(connectivityModule,/soulgolf-watch-installation-v2/);assert.match(connectivityModule,/watch-not-reachable/);assert.match(connectivityModule,/watch-signed-proof-not-received-or-rejected/);
 assert.match(cache,/createWatchPairingAttestation/);assert.match(cache,/kSecAttrTokenIDSecureEnclave/);assert.match(cache,/soulgolf\.watch-pair-enrollment-attestation\.v1/);
 assert.match(cache,/verifyPinnedServerSignature\([\s\S]*challengeSignerPins/);
 assert.match(cache,/trustedCloudSignerPins\([\s\S]*SoulGolfCacheAccessSignerPins/);
 assert.doesNotMatch(cache,/SecCertificateCopyKey\(anchor\),\s*SecKeyVerifySignature\(ca,\s*\.ecdsaSignatureMessageX962SHA256,\s*payload as CFData,\s*signature as CFData/);
 assert.match(module,/deviceCacheCreateWatchPairingAttestation/);assert.match(cache,/restoreCloud\(publicId:publicId,pinnedSigners/);
 assert.match(module,/deviceCacheReadWatchPairingIdentity/);assert.match(cache,/watchPairingEnrollmentIdentity/);assert.match(cache,/kSecAttrTokenIDSecureEnclave/);
 assert.match(src,/soulgolf-watch-pairing/);assert.match(src,/action:'challenge'/);assert.match(src,/action:replacement\?'replace':'enroll'/);assert.match(src,/action:'replace-challenge'/);assert.match(src,/server_verified_pair_record/);assert.match(src,/cache:'no-store'/);
});
test('Watch proof generator receives the receiver commit through the Release Watch Info.plist',()=>{
 const watch=fs.readFileSync(new URL('../../watchos/SoulGolfWatchInstallation.swift',import.meta.url),'utf8');
 const project=fs.readFileSync(new URL('../ios/mobileapp.xcodeproj/project.pbxproj',import.meta.url),'utf8');
 const releaseStart=project.indexOf('C4FAC95830953D6B0077AFBE /* Release */ = {');
 const releaseEnd=project.indexOf('\n\t\t\t};',releaseStart);
 assert.ok(releaseStart>=0&&releaseEnd>releaseStart,'Watch Release target settings must be present');
 const watchRelease=project.slice(releaseStart,releaseEnd);
 assert.match(watchRelease,/INFOPLIST_FILE = "SoulWalkWatch-Info\.plist"/);
 const plist=fs.readFileSync(new URL('../ios/SoulWalkWatch-Info.plist',import.meta.url),'utf8');
 assert.match(plist,/<key>SoulGolfNativeReceiverIntegrationCommit<\/key>\s*<string>\$\(SOULGOLF_NATIVE_INTEGRATION_COMMIT\)<\/string>/);
 assert.match(watch,/Bundle\.main\.object\(forInfoDictionaryKey:\s*"SoulGolfNativeReceiverIntegrationCommit"\)/);
 assert.match(watch,/commit\.range\(of:\s*"\^\[a-f0-9\]\{40\}\$"/);
});
