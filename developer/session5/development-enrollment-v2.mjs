// Synthetic-only v2 candidate builder. No activation, listeners, provider access or device import.
import {open,mkdir} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,sign,verify,X509Certificate} from 'node:crypto';
import {prepareDeviceCertificateMaterial,privateRead} from './issue-synthetic-device.mjs';
import {syntheticGPS,SYNTHETIC_COURSE_18} from './gps-synthetic-fixtures.mjs';
import {SYNTHETIC_GPS} from './transient-gps-delivery.mjs';
import {PROPOSED_DEVELOPMENT_LIFETIMES as REVIEWED} from './development-lifetime-proposal.mjs';
import {deviceEnrollmentCurrent} from './device-revocation-v2.mjs';
export const DEVELOPMENT_V2=Object.freeze({certificateDays:REVIEWED.certificateMaximumMs/86400000,enrollmentMs:REVIEWED.enrollmentMaximumMs,syntheticSessionMs:REVIEWED.syntheticSessionMaximumMs,importMs:REVIEWED.csrImportMaximumMs,statusLeaseMs:30000,networkMs:REVIEWED.transferMaximumMs});
export const DEVELOPMENT_V2_AUTHORITY_DIRECTORY=join(dirname(fileURLToPath(import.meta.url)),'private','development-v2-authority');
const hash=b=>createHash('sha256').update(b).digest('hex');
async function save(path,value){const f=await open(path,'wx',0o600);try{await f.writeFile(JSON.stringify(value,null,2)+'\n');await f.sync();}finally{await f.close();}}
export function signedMetadata(value,key){const bytes=Buffer.from(JSON.stringify(value));return {algorithm:'ECDSA-SHA256',payloadBase64:bytes.toString('base64'),signatureBase64:sign('sha256',bytes,key).toString('base64')};}
export function verifySignedMetadata(envelope,caDER,maxBytes=65536){
  if(envelope?.algorithm!=='ECDSA-SHA256'||typeof envelope.payloadBase64!=='string'||envelope.payloadBase64.length>maxBytes*1.4||typeof envelope.signatureBase64!=='string'||envelope.signatureBase64.length>512)throw Error('SIGNED_METADATA_BOUND');
  const bytes=Buffer.from(envelope.payloadBase64,'base64'),signature=Buffer.from(envelope.signatureBase64,'base64'),key=new X509Certificate(caDER).publicKey;
  if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1'||bytes.length>maxBytes||bytes.toString('base64')!==envelope.payloadBase64||signature.toString('base64')!==envelope.signatureBase64||!verify('sha256',bytes,key,signature))throw Error('SIGNED_METADATA_INVALID');
  return JSON.parse(bytes.toString('utf8'));
}
export function prepareSyntheticSessionV2({profile,createdAt,sessionId,grantId,originalDataUntil=null,syntheticFixture=null}){
  if(syntheticFixture!==null&&syntheticFixture!==SYNTHETIC_COURSE_18)throw Error('EXPLICIT_SYNTHETIC_FIXTURE_REQUIRED');
  if(profile.schemaVersion!=='soulgolf.gps.enrollment.v2'||profile.allowedSourceClass!=='SCHEMA_FIXTURE'||!Number.isSafeInteger(createdAt)||createdAt<profile.issuedAt||createdAt>=profile.enrollmentExpiresAt||!/^SYNTHETIC-[A-Za-z0-9_-]{1,140}$/.test(sessionId)||!/^SYNTHETIC-[A-Za-z0-9_-]{1,140}$/.test(grantId))throw Error('FRESH_SYNTHETIC_SESSION_REQUIRED');
  if(originalDataUntil!==null&&(!Number.isSafeInteger(originalDataUntil)||originalDataUntil<=createdAt))throw Error('ORIGINAL_DATA_ALREADY_EXPIRED');
  const expiresAt=Math.min(createdAt+DEVELOPMENT_V2.syntheticSessionMs,profile.enrollmentExpiresAt),dataUntil=Math.min(expiresAt,originalDataUntil??expiresAt);
  const binding={memberScope:profile.memberScope,installationScope:profile.installationScope,grantScope:grantId};
  const selection={sourceLayoutIndex:0,sourceLayoutId:null,holeId:101,holeNumber:1};
  const review={sourceClass:'SCHEMA_FIXTURE',publicId:'SYNTHETIC-OTTERKILL',selection,binding,fetchedAt:createdAt,displayUntil:dataUntil,licenseUntil:dataUntil,grantUntil:expiresAt,hostUntil:expiresAt,revision:1,foreground:true,revoked:false,developmentOwnerAllowed:true,attribution:'Fictional synthetic session; not STRACKA course data',coordinateReview:{fieldOrder:'named-latitude-longitude',crs:'provider-geographic-unconfirmed',evidenceRef:'SYNTHETIC-COORDINATES',bounds:syntheticGPS().scope.bounds,boundsEvidenceRef:'SYNTHETIC-BOUNDS'},evidence:{license:'SYNTHETIC-NO-LICENSED-DATA',coordinates:'SYNTHETIC-COORDINATES',selection:'SYNTHETIC-SELECTION',reviewer:'SYNTHETIC-OWNER'}};
  const permittedHostReviews=syntheticFixture===SYNTHETIC_COURSE_18?Array.from({length:18},(_,i)=>({...structuredClone(review),selection:{...selection,holeId:101+i,holeNumber:1+i},evidence:{...review.evidence,selection:'SYNTHETIC-EXPLICIT-HOLE-'+(i+1)}})):[review];
  const session={schemaVersion:'soulgolf.gps.synthetic-session.v2',enrollmentId:profile.enrollmentId,sessionId,grantId,createdAt,expiresAt,sourceClass:'SCHEMA_FIXTURE',publicId:'SYNTHETIC-OTTERKILL',binding,acquisitionReview:review,courseReviewEvidence:syntheticFixture===SYNTHETIC_COURSE_18?'SYNTHETIC-18-EXPLICIT-REVIEW':null,permittedHostReviews,...(syntheticFixture?{syntheticFixture}:{}),maximumRequests:1,maximumCredits:0};
  if(Buffer.byteLength(JSON.stringify(session))>32768)throw Error('SIGNED_SESSION_METADATA_BOUND');
  return session;
}
function sessionGrant(profile,session){
  const grant={...(session.syntheticFixture?{syntheticFixture:session.syntheticFixture}:{}),developmentPolicyVersion:2,ownerApproved:true,maximumRequests:1,maximumCredits:0,publicId:session.publicId,endpoint:SYNTHETIC_GPS,grantId:session.grantId,enrollmentId:profile.enrollmentId,sessionId:session.sessionId,accountPriceCredits:0,priceSource:'synthetic-no-charge',approvedAt:session.createdAt,expiresAt:session.expiresAt,displayUntil:session.acquisitionReview.displayUntil,selection:session.acquisitionReview.selection,memberScope:profile.memberScope,installationScope:profile.installationScope,clientCertificateSHA256:profile.clientCertificateSHA256,serverPersistence:false,devicePersistence:false,noAITransfer:true};
  for(const field of ['licenseDisplayEvidence','licenseForwardingEvidence','adapterReadyEvidence','nativeDecodeParityEvidence','transportReviewEvidence','selectionReviewEvidence','coordinateReviewEvidence'])grant[field]='SYNTHETIC-NO-LICENSED-DATA';return grant;
}
export async function prepareDevelopmentEnrollmentV2({dir,request,host,now=Date.now(),syntheticFixture=null}){
  // Always a NEW reviewed candidate directory. Never pass the completed v1 issuance directory.
  const {ca,server,client}=await prepareDeviceCertificateMaterial({dir,request,host,now,certificateDays:30});
  const expiresAt=Math.min(now+DEVELOPMENT_V2.enrollmentMs,...[ca,server,client].map(c=>Date.parse(c.validTo)));
  if(expiresAt<=now)throw Error('CERTIFICATE_ALREADY_EXPIRED');
  const enrollmentId='DEV-'+hash(request.memberScope+'\n'+request.installationScope+'\n'+request.publicKeyX963SHA256);
  const profile={schemaVersion:'soulgolf.gps.enrollment.v2',enrollmentId,origin:'https://'+host+':8449',developmentProjectRef:'rhkaerduobytsmezllpe',issuedAt:now,enrollmentExpiresAt:expiresAt,caDERBase64:ca.raw.toString('base64'),serverCertificateSHA256:hash(server.raw),clientCertificateSHA256:hash(client.raw),memberScope:request.memberScope,installationScope:request.installationScope,publicKeyX963SHA256:request.publicKeyX963SHA256,maximumSyntheticSessionMs:DEVELOPMENT_V2.syntheticSessionMs,allowedSourceClass:'SCHEMA_FIXTURE',revocation:{path:'/session5/development-enrollment-status',maxAgeMs:DEVELOPMENT_V2.statusLeaseMs}};
  const session=prepareSyntheticSessionV2({profile,createdAt:now,sessionId:'SYNTHETIC-SESSION-'+request.enrollmentNonce,grantId:'SYNTHETIC-GRANT-'+request.enrollmentNonce,syntheticFixture});
  const key=await privateRead(join(dir,'ca.key'));let signedProfile,signedSession;
  try{signedProfile=signedMetadata(profile,key);signedSession=signedMetadata(session,key);}finally{key.fill(0);}
  const response={schemaVersion:'soulgolf.gps.provisioning.v2',candidateState:'pending-owner-confirmation',createdAt:now,importBy:now+DEVELOPMENT_V2.importMs,enrollment:{memberScope:request.memberScope,installationScope:request.installationScope,enrollmentNonce:request.enrollmentNonce,publicKeyX963SHA256:request.publicKeyX963SHA256},clientCertificateDERBase64:client.raw.toString('base64'),serverCertificateDERBase64:server.raw.toString('base64'),profile,sessionAuthorization:session,signedProfile,signedSession};
  if(Buffer.byteLength(JSON.stringify(profile))>16384||Buffer.byteLength(JSON.stringify(response))>65536)throw Error('PROVISIONING_METADATA_BOUND');
  const grant=sessionGrant(profile,session);
  const record={schemaVersion:'soulgolf.gps.enrollment-record.v2',enrollmentId,memberScope:profile.memberScope,installationScope:profile.installationScope,publicKeyX963SHA256:profile.publicKeyX963SHA256,clientCertificateSHA256:profile.clientCertificateSHA256,issuedAt:now,expiresAt,state:'pending-owner-confirmation'};
  await save(join(dir,'device-provisioning-v2.candidate.json'),response);await save(join(dir,'enrollment-record-v2.candidate.json'),record);
  await save(join(dir,'synthetic-server-v2.candidate.json'),{schemaVersion:'soulgolf.synthetic-server.v2',activationState:'pending-owner-confirmation',revocationAuthorityDirectory:DEVELOPMENT_V2_AUTHORITY_DIRECTORY,provisioningPackagePath:join(dir,'device-provisioning-v2.candidate.json'),listenHost:host,listenPort:8449,tls:{key:join(dir,'server.key'),cert:join(dir,'server.crt'),ca:join(dir,'ca.crt')},grant});
  await save(join(dir,'issuance-v2-result.json'),{scope:'SYNTHETIC-ONLY',activationState:'pending-owner-confirmation',issuedAt:now,importBy:response.importBy,enrollmentExpiresAt:expiresAt,syntheticSessionExpiresAt:session.expiresAt,certificateDays:30,phonePrivateKeyGeneratedOrExported:false});
  return {response,record,grant,caSHA256:hash(ca.raw)};
}
export async function prepareSessionRenewalV2({dir,authorityDirectory=DEVELOPMENT_V2_AUTHORITY_DIRECTORY,sessionId,grantId,now=Date.now(),originalDataUntil=null,syntheticFixture=null}){
  const original=JSON.parse((await privateRead(join(dir,'device-provisioning-v2.candidate.json'))).toString('utf8')),config=JSON.parse((await privateRead(join(dir,'synthetic-server-v2.candidate.json'))).toString('utf8'));
  const profile=verifySignedMetadata(original.signedProfile,Buffer.from(original.profile.caDERBase64,'base64'),16384);
  if(!await deviceEnrollmentCurrent(authorityDirectory,config.grant,now))throw Error('INDEPENDENT_ACTIVE_DEVICE_REQUIRED');
  const session=prepareSyntheticSessionV2({profile,createdAt:now,sessionId,grantId,originalDataUntil,syntheticFixture}),key=await privateRead(join(dir,'ca.key'));let signedSession;
  try{signedSession=signedMetadata(session,key);}finally{key.fill(0);}
  const sessionDir=join(dir,'sessions',sessionId);await mkdir(sessionDir,{recursive:true,mode:0o700});
  const packet={schemaVersion:'soulgolf.gps.synthetic-session-package.v2',candidateState:'pending-owner-confirmation',createdAt:now,importBy:now+DEVELOPMENT_V2.importMs,enrollmentId:profile.enrollmentId,clientCertificateSHA256:profile.clientCertificateSHA256,sessionAuthorization:session,signedSession};
  const sessionPackagePath=join(sessionDir,'session-review.candidate.json'),server={...config,activationState:'pending-owner-confirmation',revocationAuthorityDirectory:authorityDirectory,sessionPackagePath,grant:sessionGrant(profile,session)};
  await save(sessionPackagePath,packet);await save(join(sessionDir,'synthetic-server.candidate.json'),server);
  return {packet,server,sessionPackagePath};
}
