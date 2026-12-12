import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { X509Certificate, createPrivateKey } from 'node:crypto';
import { signedMetadata } from './development-enrollment-v2.mjs';
import { COMPLETE_PROVIDER_PRICE, verifyCompleteCourseReview } from './complete-course-policy.mjs';
import { prepareRequestTimeCompleteCourseScope, createRequestTimeCompleteCourseReviewResolver, createRequestTimeCompleteCoursePolicyHandler, deriveRequestTimeNativeReview } from './request-time-complete-course-scope.mjs';
import { createCompleteCourseHandler, MOBILE_COURSE_ONCE_ROUTE } from './complete-course-delivery.mjs';
import { issueRequestTimeCoursePermission } from './request-time-course-permission.mjs';
import { prepareOwnerCompleteCourseHandlers } from './serve-complete-course.mjs';
import { COMPLETE_DIRECTORY_BINDINGS } from './complete-course-discovery-bindings.mjs';
import { createHash } from 'node:crypto';
import { Readable, Writable } from 'node:stream';

const sha = b => createHash('sha256').update(b).digest('hex');
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'soulgolf-request-time-scope-'));
  const caKeyPath = join(dir, 'ca.key'), caPath = join(dir, 'ca.pem');
  execFileSync('/usr/bin/openssl', ['ecparam','-name','prime256v1','-genkey','-noout','-out',caKeyPath], { stdio:'ignore' });
  execFileSync('/usr/bin/openssl', ['req','-new','-x509','-key',caKeyPath,'-out',caPath,'-days','2','-subj','/CN=SYNTHETIC-SCOPE-CA',
    '-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign'], { stdio:'ignore' });
  const ca = new X509Certificate(await (await import('node:fs/promises')).readFile(caPath));
  const signingKey = createPrivateKey(await (await import('node:fs/promises')).readFile(caKeyPath));
  const now = Date.now(), peer = Buffer.from('synthetic-verified-mTLS-peer');
  const profile = { schemaVersion:'soulgolf.gps.enrollment.v2', enrollmentId:'DEV-'+'a'.repeat(64),
    memberScope:'NEW-MEMBER', installationScope:'NEW-INSTALL', clientCertificateSHA256:sha(peer),
    publicKeyX963SHA256:'b'.repeat(64), enrollmentExpiresAt:now+900000, caDERBase64:ca.raw.toString('base64') };
  const signedProfile = signedMetadata(profile, signingKey), stableProfilePayload = Buffer.from(JSON.stringify(profile));
  const activeEnrollment = { memberScope:profile.memberScope, installationScope:profile.installationScope,
    enrollmentId:profile.enrollmentId, clientCertificateSHA256:profile.clientCertificateSHA256,
    publicKeyX963SHA256:profile.publicKeyX963SHA256, enrollmentExpiresAt:profile.enrollmentExpiresAt,
    validUntil:profile.enrollmentExpiresAt, entitlementUntil:now+600000, entitlementRevision:4,
    providerUpdateRevision:2, verifiedProfile:profile, stableProfilePayload, signedProfile };
  const approval = { ownerApproved:true, publicId:'2XS4FGGP', endpoint:'/courses/getCourseGroupDetail',
    sessionId:'SYNTHETIC-OWNER-ONE-SHOT', evidenceRef:'SYNTHETIC-OWNER-APPROVAL', maximumRequests:1, maximumCredits:3,
    approvedAt:now, expiresAt:now+600000, displayUntil:now+600000, licenseUntil:now+600000, hostUntil:now+600000,
    licenseEvidenceRef:'SYNTHETIC-LICENSE', pricing:{...COMPLETE_PROVIDER_PRICE,confirmedAt:now},
    discoveryAssociation:COMPLETE_DIRECTORY_BINDINGS['2XS4FGGP'], watchTransfer:false, serverPersistence:false, devicePersistence:false };
  const nativeReview = { nativeIntegrationCommit:'a752ded1bfab6ef277e06f48ae7a83e4c88d73d8', associationSourceSHA256:'1a62fe24684c66844fdc0b3e606699e0e804d7afae6b82294537df4360984ef5',
    cameraEvidenceRef:'SESSION3-INSTALLED-V3-PHYSICAL-REVIEW-20261119', membershipRule:'reviewed-course-root-partial-scorecards-v3',
    referenceCoordinatesAreNotTargets:true, holeImagesRequireExplicitAssociation:true, yardageUnit:'provider-unconfirmed' };
  return { dir, ca, caDER:ca.raw, signingKey, now, peer, profile, signedProfile, stableProfilePayload,
    activeEnrollment, approval, nativeReview };
}

test('request-time policy binds Build candidate scope to a newly enrolled member without requiring a prior cache', async () => {
  const f = await fixture();
  try {
    const scope = prepareRequestTimeCompleteCourseScope({ activeEnrollment:f.activeEnrollment, approval:f.approval,
      nativeReview:f.nativeReview, signingKey:Buffer.from(f.signingKey.export({format:'pem',type:'pkcs8'})), caDER:f.caDER, now:f.now });
    assert.equal(scope.review.policy.binding.memberScope,'NEW-MEMBER');
    assert.equal(scope.review.policy.binding.installationScope,'NEW-INSTALL');
    assert.equal(scope.review.policy.maximumRequests,1);
    assert.equal(scope.review.policy.maximumCredits,3);
    assert.equal(scope.review.policy.capabilities.watchTransfer,false);
    assert.equal(scope.review.policy.devicePersistence,false);
    assert.equal(scope.review.policy.serverPersistence,false);
    assert.equal(scope.review.policy.stableProfileSHA256,sha(f.stableProfilePayload));
  } finally { await rm(f.dir,{recursive:true,force:true}); }
});

test('policy bootstrap returns the exact signed review packet without provider dispatch',async()=>{
 const f=await fixture();
 try{
  const key=Buffer.from(f.signingKey.export({format:'pem',type:'pkcs8'}));
  const resolve=createRequestTimeCompleteCourseReviewResolver({resolveActiveEnrollment:async req=>req.socket.authorized?f.activeEnrollment:null,
   approval:f.approval,nativeReview:f.nativeReview,signingKey:key,caDER:f.caDER,ledgerDir:join(f.dir,'ledger'),now:()=>f.now});
  const handler=createRequestTimeCompleteCoursePolicyHandler({resolveScope:resolve,now:()=>f.now});
  const req=Readable.from([Buffer.from(JSON.stringify({publicId:'2XS4FGGP',requestId:'policy-bootstrap-1'}))]);
  req.method='POST';req.url='/session5/course-detail-policy';req.headers={authorization:'Bearer SYNTHETIC_TOKEN'};req.socket={encrypted:true,authorized:true,getPeerCertificate:()=>({raw:f.peer})};
  const res={headersSent:false,writableEnded:false,destroyed:false,writeHead(status,headers){this.status=status;this.headers=headers;this.headersSent=true;},end(body){this.body=body;this.writableEnded=true;}};
  await handler(req,res);assert.equal(res.status,200);assert.equal(res.headers['Cache-Control'],'private, no-store, max-age=0');
  const body=JSON.parse(res.body);assert.equal(body.schemaVersion,'soulgolf.complete-course-review.v1');assert.equal(body.requestId,'policy-bootstrap-1');
  assert.equal(body.providerRequests,0);assert.equal(body.paidRequestsAuthorized,0);assert.equal(body.watchTransfer,false);
  const checked=verifyCompleteCourseReview(body.reviewPacket,{profile:f.profile,stableProfilePayload:f.stableProfilePayload,caDER:f.caDER,now:f.now});
  assert.equal(checked.coursePolicySHA256,body.coursePolicySHA256);assert.equal(checked.policy.binding.memberScope,'NEW-MEMBER');
  assert.equal(checked.policy.binding.installationScope,'NEW-INSTALL');assert.equal(checked.policy.capabilities.watchTransfer,false);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('standing Development authorization derives fresh bounded scopes across normal member requests',async()=>{
 const f=await fixture();
 try{
  const profile={...f.profile,enrollmentExpiresAt:f.now+90*24*60*60_000};
  const signedProfile=signedMetadata(profile,f.signingKey);
  const activeEnrollment={...f.activeEnrollment,verifiedProfile:profile,stableProfilePayload:Buffer.from(JSON.stringify(profile)),
   signedProfile,enrollmentExpiresAt:profile.enrollmentExpiresAt,validUntil:profile.enrollmentExpiresAt,
   entitlementUntil:profile.enrollmentExpiresAt};
  const standing={...f.approval,sessionId:'DEV-STANDING-STRACKA-20261204',evidenceRef:'OWNER-STANDING-DEV-STRACKA-20261204',
   approvedAt:f.now-1000,expiresAt:f.now+365*24*60*60_000,displayUntil:f.now+365*24*60*60_000,
   licenseUntil:f.now+365*24*60*60_000,hostUntil:f.now+365*24*60*60_000,
   pricing:{...COMPLETE_PROVIDER_PRICE,confirmedAt:COMPLETE_PROVIDER_PRICE.quotedAt}};
  const key=Buffer.from(f.signingKey.export({format:'pem',type:'pkcs8'}));
  const first=prepareRequestTimeCompleteCourseScope({activeEnrollment,approval:standing,nativeReview:f.nativeReview,signingKey:key,caDER:f.caDER,now:f.now});
  const laterAt=f.now+24*60*60_000;
  const later=prepareRequestTimeCompleteCourseScope({activeEnrollment,approval:standing,nativeReview:f.nativeReview,signingKey:key,caDER:f.caDER,now:laterAt});
  assert.equal(first.review.policy.ownerSpendingApproval.evidenceRef,'OWNER-STANDING-DEV-STRACKA-20261204');
  assert.equal(first.review.policy.approvedAt,f.now);assert.equal(later.review.policy.approvedAt,laterAt);
  assert.equal(first.review.policy.expiresAt,f.now+30*24*60*60_000);
  assert.equal(later.review.policy.expiresAt,laterAt+30*24*60*60_000);
  assert.equal(first.review.policy.capabilities.watchTransfer,false);
  assert.equal(first.review.policy.maximumRequests,1); // one provider call per signed, one-use request permission
  assert.equal(first.review.policy.maximumCredits,3); // per-request Stony Ford price ceiling, not a cumulative account quota
 }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('request-time native review derives candidate fields only from the signed review and exact manifest',()=>{
  const manifest=Buffer.from(JSON.stringify({buildNumber:99,sourceCommit:'a752ded1bfab6ef277e06f48ae7a83e4c88d73d8',
    nativeIntegrationCommit:'c'.repeat(40),app:{bundleId:'com.soulanova.wellness',build:'99'},
    watch:{bundleId:'com.soulanova.wellness.watchkitapp',build:'99'},
    reviewedNativeMetadata:{nativeIntegrationCommit:'c'.repeat(40),associationSourceSHA256:'d'.repeat(64),membershipRule:'reviewed-course-root-partial-scorecards-v3',
      cameraEvidenceRef:'SESSION3-INSTALLED-V3-PHYSICAL-REVIEW-20261119'}}));
  const payload={schemaVersion:'soulgolf.detached-source-review.v1',purpose:'development-static-source-and-archive-review',
    reviewedAt:1000,reviewStatus:'PASS_STATIC_REVIEW',sourceTree:{sourceCommit:'a752ded1bfab6ef277e06f48ae7a83e4c88d73d8',gitTree:'e'.repeat(40)},
    archive:{appBuild:99,watchBuild:99,appBundleId:'com.soulanova.wellness',watchBundleId:'com.soulanova.wellness.watchkitapp',teamIdentifier:'3TYC2X852W',
      archiveTreeSHA256:'f'.repeat(64),featureManifestSHA256:sha(manifest),hermesSHA256:'1'.repeat(64)},reviewedFiles:[],limitations:[],
    nonAuthorizations:{acquisitionCapabilityIssued:false,deploymentAuthorized:false,listenerStartAuthorized:false,productionChangeAuthorized:false,
      providerRequestAuthorized:false,providerSpendingAuthorized:false,watchTransferAuthorized:false}};
  const verifyReview=(bytes,signature)=>{assert.equal(signature.valid,true);assert.deepEqual(JSON.parse(bytes),payload);return {valid:true,payload};};
  const result=deriveRequestTimeNativeReview({reviewPayloadBytes:Buffer.from(JSON.stringify(payload)),reviewSignature:{valid:true},
    featureManifestBytes:manifest,verifyReview});
  assert.equal(result.candidate.buildNumber,99);assert.equal(result.nativeReview.nativeIntegrationCommit,'c'.repeat(40));
  assert.equal(result.nativeReview.associationSourceSHA256,'d'.repeat(64));assert.equal(result.review.nonAuthorizations.providerSpendingAuthorized,false);
  assert.throws(()=>deriveRequestTimeNativeReview({reviewPayloadBytes:Buffer.from(JSON.stringify(payload)),reviewSignature:{valid:true},
    featureManifestBytes:Buffer.from('{}'),verifyReview}),/FEATURE_MANIFEST_HASH_MISMATCH/);
  assert.throws(()=>deriveRequestTimeNativeReview({reviewPayloadBytes:Buffer.from(JSON.stringify(payload)),reviewSignature:{valid:true},
    featureManifestBytes:Buffer.from(JSON.stringify({buildNumber:99,sourceCommit:'a752ded1bfab6ef277e06f48ae7a83e4c88d73d8',
      nativeIntegrationCommit:'c'.repeat(40),app:{bundleId:'com.soulanova.wellness',build:'99'},watch:{bundleId:'com.soulanova.wellness.watchkitapp',build:'99'},
      reviewedNativeMetadata:{nativeIntegrationCommit:'c'.repeat(40),associationSourceSHA256:'d'.repeat(64),membershipRule:'reviewed-course-root-partial-scorecards-v3'}})),verifyReview}),/FEATURE_MANIFEST_HASH_MISMATCH/);
});

test('request-time policy fails closed on mismatched or expired enrollment and non-phone-only grant', async () => {
  const f = await fixture();
  try {
    const args={activeEnrollment:f.activeEnrollment,approval:f.approval,nativeReview:f.nativeReview,
      signingKey:Buffer.from(f.signingKey.export({format:'pem',type:'pkcs8'})),caDER:f.caDER,now:f.now};
    for (const activeEnrollment of [
      {...f.activeEnrollment,memberScope:'OTHER-MEMBER'},
      {...f.activeEnrollment,installationScope:'OTHER-INSTALL'},
      {...f.activeEnrollment,validUntil:f.now-1},
      {...f.activeEnrollment,stableProfilePayload:Buffer.from('{}')},
    ]) assert.throws(()=>prepareRequestTimeCompleteCourseScope({...args,activeEnrollment}));
    for (const approval of [{...f.approval,maximumCredits:4},{...f.approval,maximumRequests:2},
      {...f.approval,watchTransfer:true},{...f.approval,pricing:{...f.approval.pricing,accountPriceCredits:4}}])
      assert.throws(()=>prepareRequestTimeCompleteCourseScope({...args,approval}));
  } finally { await rm(f.dir,{recursive:true,force:true}); }
});

test('review resolver derives only from the authenticated request and verified current enrollment', async () => {
  const f=await fixture();
  try {
    const resolveActiveEnrollment=async req=>req.socket.authorized?f.activeEnrollment:null;
    const resolve=createRequestTimeCompleteCourseReviewResolver({resolveActiveEnrollment,approval:f.approval,nativeReview:f.nativeReview,
      signingKey:Buffer.from(f.signingKey.export({format:'pem',type:'pkcs8'})),caDER:f.caDER,ledgerDir:join(f.dir,'ledger'),now:()=>f.now});
    const req={socket:{authorized:true}};
    const result=await resolve(req,'2XS4FGGP',f.now);
    assert.equal(result.review.policy.memberScope,undefined);
    assert.equal(result.review.policy.binding.memberScope,'NEW-MEMBER');
    assert.equal(result.ledgerDir,join(f.dir,'ledger'));
    assert.equal(await resolve(req,'ATTACKER-COURSE',f.now),null);
    assert.equal(await resolve({socket:{authorized:false}},'2XS4FGGP',f.now),null);
  } finally { await rm(f.dir,{recursive:true,force:true}); }
});

test('Development startup mounts request-time first-course handler without a startup member profile or prior cache',async()=>{
  const f=await fixture(),enrollmentDir=join(f.dir,'enrollment'),approvalPath=join(f.dir,'approval.json'),reviewPayloadPath=join(f.dir,'review.json'),
    reviewSignaturePath=join(f.dir,'review-signature.json'),featureManifestPath=join(f.dir,'feature-manifest.json');
  const {mkdir,writeFile,chmod,rm}=await import('node:fs/promises');await mkdir(enrollmentDir,{mode:0o700});
  const caKey=Buffer.from(f.signingKey.export({format:'pem',type:'pkcs8'}));
  for(const [path,bytes] of [[join(enrollmentDir,'ca.crt'),f.caDER],[join(enrollmentDir,'ca.key'),caKey],
    [approvalPath,Buffer.from(JSON.stringify({...f.approval,sessionId:'STARTUP-SYNTHETIC',buildNumber:99,
      sourceCommit:'a752ded1bfab6ef277e06f48ae7a83e4c88d73d8',nativeIntegrationCommit:'c'.repeat(40),
      associationSourceSHA256:'d'.repeat(64),membershipRule:'reviewed-course-root-partial-scorecards-v3',
      reviewPayloadSHA256:sha(Buffer.from('{}')),featureManifestSHA256:'f'.repeat(64),noRetry:true,
      pricing:{...COMPLETE_PROVIDER_PRICE,confirmedAt:f.now}}))],
    [reviewPayloadPath,Buffer.from('{}')],[reviewSignaturePath,Buffer.from('{}')],[featureManifestPath,Buffer.from('{}')]]){
      await writeFile(path,bytes,{mode:0o600});await chmod(path,0o600);
    }
  const runtimeConfig={schemaVersion:'soulgolf.request-time-course-acquisition.v1',enabled:true,environment:'development',
    projectRef:'rhkaerduobytsmezllpe',publicId:'2XS4FGGP',ownerApprovalPath:approvalPath,reviewPayloadPath,reviewSignaturePath,featureManifestPath,
    caCertificateFile:'/etc/soulanova-dev/watch-v3/issuer-ca.crt',caPrivateKeyFile:'/etc/soulanova-dev/watch-v3/issuer-ca.key',
    providerCredentialsPath:'/synthetic/provider.json',ledgerDirectory:'/var/lib/soulgolf-dev/runtime/request-time-course-acquisition',
    serverCertificateSHA256:'1'.repeat(64),maximumRequests:1,maximumCredits:3,noRetry:true,
    watchTransfer:false,serverPersistence:false,devicePersistence:false};
  const candidate={buildNumber:99,sourceCommit:'a752ded1bfab6ef277e06f48ae7a83e4c88d73d8',sourceTreeID:'a'.repeat(40),
    archiveSHA256:'b'.repeat(64),manifestSHA256:'f'.repeat(64),nativeIntegrationCommit:'c'.repeat(40),
    associationSourceSHA256:'d'.repeat(64),membershipRule:'reviewed-course-root-partial-scorecards-v3',nativeReviewSHA256:'9'.repeat(64)};
  try{
    const prepared=await prepareOwnerCompleteCourseHandlers({schemaVersion:'soulgolf.complete-course-server.v2',environment:'development',
      transportMode:'stable-development-gateway',stableOrigin:'https://golf-dev.soulanova.com',serviceOrigin:'https://golf-dev.soulanova.com',
      stableServerCertificateFile:'/synthetic/server.crt',enrollmentDirectory:enrollmentDir,providerCredentialsPath:'/synthetic/provider.json',
      requestTimeCourseAcquisition:runtimeConfig,cachePermissionIssuance:{schemaVersion:'soulgolf.device-course-cache-permission-issuer.v1',
        enabled:true,watchTransfer:false,serverPersistence:false,deviceBackup:false}},
      {preflight:async()=>({ready:false,failures:['LEGACY_STARTUP_MEMBER_PROFILE_UNAVAILABLE'],profile:null}),
       resolveActiveEnrollment:async()=>f.activeEnrollment,loadPublicKey:async()=>'synthetic-public-key',
       readProtectedFile:async path=>path==='/etc/soulanova-dev/watch-v3/issuer-ca.crt'?f.caDER:
        path==='/etc/soulanova-dev/watch-v3/issuer-ca.key'?caKey:readFile(path),
       registerCachePermission:()=> '0'.repeat(64),
       requestTimeLedgerDirectory:join(f.dir,'ledger-root'),
       loadRequestTimeCandidate:async()=>({candidate,nativeReview:{...f.nativeReview,nativeIntegrationCommit:candidate.nativeIntegrationCommit,
         associationSourceSHA256:candidate.associationSourceSHA256,membershipRule:candidate.membershipRule},review:{reviewStatus:'PASS_STATIC_REVIEW'}}),
       preflightWatch:async()=>({ready:false}) ,tlsLeafCertificateDER:Buffer.from('synthetic-cert'),tlsLeafPrivateKey:Buffer.from('synthetic-key')});
    assert.equal(prepared.check.ready,false);assert.equal(typeof prepared.courseOnceHandler,'function',JSON.stringify(prepared.requestTimeReadiness));
    assert.equal(prepared.routeReadiness.courseAcquisition,true);assert.equal(prepared.routeReadiness.cacheAccess,false);
    assert.equal(prepared.requestTimeReadiness.available,true);
  }finally{await rm(f.dir,{recursive:true,force:true});}
});

test('existing /course-once handler can construct the scoped review at request time and remains one-shot', async () => {
  const f=await fixture();
  try {
    const ledgerDir=join(f.dir,'ledger'),{mkdir}=await import('node:fs/promises');await mkdir(ledgerDir,{mode:0o700});
    const scopeResolver=async(req,publicId)=>{
      if(publicId!=='2XS4FGGP')return null;
      const scoped=prepareRequestTimeCompleteCourseScope({activeEnrollment:f.activeEnrollment,approval:f.approval,
        nativeReview:f.nativeReview,signingKey:Buffer.from(f.signingKey.export({format:'pem',type:'pkcs8'})),caDER:f.caDER,now:f.now});
      return {review:scoped.review,ledgerDir};
    };
    const handler=createCompleteCourseHandler({ledgerDir,liveDispatchEnabled:true,resolveRequestReview:scopeResolver,
      resolveActiveEnrollment:async()=>f.activeEnrollment,createServices:()=>({authorize:async(_req,{grantId})=>({authorized:true,
        memberScope:f.profile.memberScope,installationScope:f.profile.installationScope,grantId,expiresAt:f.now+500000}),
        isCurrent:async()=>true,subscribeRevocation:()=>()=>{},releaseBinding:()=>{}}),deviceCurrent:async()=>true,
      reviewedPublicKeyX963SHA256:null,requestPermissionCA:f.caDER,
      issueRequestTimeCoursePermission:async input=>issueRequestTimeCoursePermission({...input,signingKey:Buffer.from(f.signingKey.export({format:'pem',type:'pkcs8'})),now:f.now}),
      providerPermissionGate:async()=>true,
      createAdapter:async()=>({authenticate:async()=>{throw Error('TEST_STOPS_BEFORE_PROVIDER_AUTH');},dispose(){},bearer:null,expiresAt:0})});
    const req=Readable.from([Buffer.from(JSON.stringify({publicId:'2XS4FGGP',requestId:'SYNTHETIC-REQUEST'}))]);
    req.method='POST';req.url=MOBILE_COURSE_ONCE_ROUTE;req.headers={authorization:'Bearer synthetic'};
    req.socket={encrypted:true,authorized:true,getPeerCertificate:()=>({raw:f.peer})};
    const res=new Writable({write(_c,_e,cb){cb();}});res.headersSent=false;res.writeHead=code=>{res.statusCode=code;res.headersSent=true;};
    await handler(req,res);assert.equal(res.statusCode,503);
    const files=await (await import('node:fs/promises')).readdir(ledgerDir);assert.equal(files.filter(n=>n.endsWith('.attempt.json')).length,1);
  } finally { await rm(f.dir,{recursive:true,force:true}); }
});
