// Dedicated Development gateway. Fixture route never has a provider adapter; live route is default-closed.
import {createHash,randomBytes} from 'node:crypto';
import {createServer} from 'node:https';import {readFile,mkdir,open,lstat,rename,access} from 'node:fs/promises';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {createSyntheticConnectionHandler} from './synthetic-connection.mjs';
import {createPersistentEnrollment} from './persistent-enrollment.mjs';
import {createEnrolledDelivery} from './enrolled-delivery.mjs';
import {developmentMemberVerifier,createInstallationAuthorizer} from './owner-delivery.mjs';
import {createTransientCourseHandler} from './session4/transient-course-proxy.mjs';
import {prepareBoundedLiveAttempt,liveAttemptPreflight,OWNER_GEOMETRY_SCOPE} from './bounded-live-attempt.mjs';
import {createReceiveGrant} from './receive-grant.mjs';
import {identityFromRetainedSearch} from './bounded-live-attempt.mjs';
import {readOwnerOnly} from './prepare-development-config.mjs';
export function schemaFixture(raw){const v=structuredClone(raw);v.publicId='SCHEMA-connection-course';v.name='Generated schema connection test';v.holes=v.holes.map(h=>({holeId:h.DEMOHoleId,holeNumber:h.DEMOHoleNumber}));for(const g of v.gpsItems)if(g.gpsType==='TeeBoxTrace')g.gpsType='TeeboxTrace';return v;}
async function metadataSeal(root,name,fields){const d=join(root,'schema-dispatch');await mkdir(d,{mode:0o700,recursive:true});const s=await lstat(d);if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077))throw Error('Private state required');const f=await open(join(d,name+'.json'),'wx',0o600);try{await f.writeFile(JSON.stringify(fields));await f.sync();}finally{await f.close();}}
export function createDevelopmentGateway(c,{fixture,verifyMember,fetcher=fetch,now=Date.now}={}){
 const legacy=createSyntheticConnectionHandler({...c,mode:'synthetic-connection-only',liveProviderDeliveryEnabled:false,fixture,verifyMember,now});
 const sample=schemaFixture(fixture);
 const prepareSchemaScope=async b=>{
  const grantId=b.grantId??'DEV-schema-'+c.pairingCodeHash.slice(0,24),expiresAt=b.until;
  const approval={separatelyApproved:true,usageReconciled:true,ownerLocalMethodPermitted:true,transientDeviceDisplayPermitted:true,noAITransfer:true,serverPersistence:false,devicePersistence:false,maximumCredits:3,installationScopeHash:b.installationScopeHash,grantId,publicId:sample.publicId,deliveryUntil:expiresAt};
  const authorize=createInstallationAuthorizer({...b,approval,now});
  const handler=createTransientCourseHandler({approval,authorize,now,reserve:async()=>{await metadataSeal(c.directory,grantId,{schema:1,fixtureOnly:true,creditExposure:0,at:now()});return{};},forward:async()=>new Response(JSON.stringify(sample),{headers:{'content-type':'application/json'}})});
  const boundHandler=async(req,res)=>{
   if(req.method!=='POST'||req.url!=='/course-once')return handler(req,res);
   try{let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2048)throw Error('Bound');}const input=JSON.parse(body);return handler({method:req.method,url:req.url,socket:req.socket,headers:req.headers,soulGolfRequestId:input?.requestId,async *[Symbol.asyncIterator](){yield Buffer.from(body);}},res);}catch{res.writeHead(400,{'Content-Type':'application/json','Cache-Control':'private, no-store'});res.end('{"status":"unavailable"}');}
  };
  return{handler:boundHandler,sourceClass:'SCHEMA_FIXTURE',grantId,publicId:sample.publicId,expiresAt};
 };
 const schema=createEnrolledDelivery({...c,sourceClass:'SCHEMA_FIXTURE',verifyMember,now,prepareScope:prepareSchemaScope});
 const scopedApprovalValid=()=>{
  if(c.searchAttemptId!==OWNER_GEOMETRY_SCOPE)return true;
  const a=c.scopedOwnerAuthorization;return a?.attemptId===OWNER_GEOMETRY_SCOPE&&a.publicId==='2FYFPX7Z'&&a.operation==='combined-detail'&&a.maximumCredits===3&&a.maximumRequests===1&&a.retries===false&&a.automaticRetrieval===false&&Number.isFinite(a.ownerApprovedAt)&&a.ownerApprovedAt<=now();
 };
 let preparedLive=null;
 const primeLive=()=>{
  if(!scopedApprovalValid()||c.liveProviderDeliveryEnabled!==true||c.liveDeviceFlowVerified!==true||c.ownerLiveExecutionApproved!==true||!c.providerDirectory)return Promise.reject(Error('Live route not approved'));
  if(!preparedLive)preparedLive=prepareBoundedLiveAttempt({directory:c.providerDirectory,approval:{ownerExecutionApproved:true},balanceEvidence:c.balanceEvidence,deviceFlowVerified:c.liveDeviceFlowVerified,cleanupVerified:c.cleanupVerified===true,developmentProxy:true,attemptId:c.searchAttemptId??'owner-live-once-2026-11-14',retainIdentityDiagnostics:c.retainApprovedIdentityDiagnostics===true,detailOnlyEvidence:c.retainedSearchIdentity??null,fetcher,now,onOwnerLocalIdentity:v=>{liveIdentity=v.publicId;},onProgress:async value=>{liveProgress={...liveProgress,...value,...(value.httpStatus?{lastHTTPStatus:value.httpStatus,lastHTTPStage:value.stage}:{})};const p=join(c.directory,'live-progress.json'),t=p+'.'+randomBytes(8).toString('hex');const f=await open(t,'wx',0o600);try{await f.writeFile(JSON.stringify({...liveProgress,at:now()}));await f.sync();}finally{await f.close();}await rename(t,p);}}).then(attempt=>{const timer=setTimeout(()=>{attempt.dispose();liveIdentity=null;liveProgress={...liveProgress,tokenExpired:true};},Math.max(0,attempt.deadline()-now()));timer.unref?.();return attempt;});
  return preparedLive;
 };
 let liveIdentity=null,liveProgress={stage:'NOT_STARTED'};
 const prepareLiveScope=async b=>{
  // This path cannot enable itself from a client header, pairing code, or public request.
  if(!scopedApprovalValid()||c.liveProviderDeliveryEnabled!==true||c.liveDeviceFlowVerified!==true||c.ownerLiveExecutionApproved!==true||!c.providerDirectory)throw Error('Live route not approved');
  if(['owner-final-detail-2026-11-15-8b46313',OWNER_GEOMETRY_SCOPE].includes(c.searchAttemptId)){
   // Preserve the existing credit/security preflight. Neither issue nor reconnect exchanges a provider token.
   if(!liveAttemptPreflight({ownerExecutionApproved:c.ownerLiveExecutionApproved,balanceEvidence:c.balanceEvidence,deviceFlowVerified:c.liveDeviceFlowVerified,cleanupVerified:c.cleanupVerified,now:now()}))throw Object.assign(Error('Receive preflight unavailable'),{code:'GOLF_GRANT_PREFLIGHT'});
   const identity=identityFromRetainedSearch(c.retainedSearchIdentity);if(identity.publicId!=='2FYFPX7Z')throw Error('Exact final scope required');
   return createReceiveGrant({binding:b,publicId:identity.publicId,expiresAt:b.until,prepareAttempt:primeLive,now});
  }
  if(!liveAttemptPreflight({ownerExecutionApproved:c.ownerLiveExecutionApproved,balanceEvidence:c.balanceEvidence,deviceFlowVerified:c.liveDeviceFlowVerified,cleanupVerified:c.cleanupVerified,now:now()}))throw Object.assign(Error('Receive preflight unavailable'),{code:'GOLF_GRANT_PREFLIGHT'});
  const attempt=await primeLive();if(attempt.deadline()<=now())throw Object.assign(Error('Receive grant expired'),{code:'GOLF_GRANT_EXPIRED'});const publicId=liveIdentity;
  const grantId=b.grantId??'DEV-live-'+c.pairingCodeHash.slice(0,24),expiresAt=Math.min(b.until,attempt.deadline());
  const handler=attempt.createDeviceHandler({...b,grantId,deliveryUntil:expiresAt});
  return{handler,sourceClass:'STRACKA_INTERNAL',grantId,publicId,expiresAt};
 };
 const live=createEnrolledDelivery({...c,sourceClass:'STRACKA_INTERNAL',verifyMember,now,prepareScope:prepareLiveScope});
 const deliveryPreflight=async()=>{
  if(!scopedApprovalValid()||!['owner-final-detail-2026-11-15-8b46313',OWNER_GEOMETRY_SCOPE].includes(c.searchAttemptId)||c.liveProviderDeliveryEnabled!==true||c.ownerLiveExecutionApproved!==true||!c.providerDirectory)return{eligible:false,code:'GOLF_DELIVERY_DISABLED'};
  const e=c.balanceEvidence;if(!Number.isFinite(e?.verifiedAt)||now()-e.verifiedAt>3600000)return{eligible:false,code:'GOLF_BALANCE_EVIDENCE_EXPIRED'};
  if(!liveAttemptPreflight({ownerExecutionApproved:c.ownerLiveExecutionApproved,balanceEvidence:e,deviceFlowVerified:c.liveDeviceFlowVerified,cleanupVerified:c.cleanupVerified,now:now()}))return{eligible:false,code:'GOLF_GRANT_PREFLIGHT'};
  try{const identity=identityFromRetainedSearch(c.retainedSearchIdentity);if(identity.publicId!=='2FYFPX7Z')return{eligible:false,code:'GOLF_RECEIVE_SCOPE'};}catch{return{eligible:false,code:'GOLF_RECEIVE_SCOPE'};}
  try{await access(join(c.providerDirectory,c.searchAttemptId,'token-exchange.json'));return{eligible:false,code:'GOLF_GRANT_CONSUMED'};}catch(e){if(e.code!=='ENOENT')return{eligible:false,code:'GOLF_GRANT_PREFLIGHT'};}
  return{eligible:true,code:'GOLF_GRANT_NOT_ISSUED'};
 };
 const persistent=createPersistentEnrollment(c,{verifyMember,now,deliveryPreflight,prepareScope:(scope,b)=>scope==='SCHEMA_FIXTURE'?prepareSchemaScope(b):prepareLiveScope(b)});
 const gateway=(req,res)=>{
  if(req.url?.startsWith('/device/')||String(req.headers['x-soulgolf-grant']??'').startsWith('DEV-persistent-'))return persistent(req,res);
  if(req.method==='GET'&&req.url==='/health'){
   if(req.socket?.encrypted!==true||req.headers.origin){res.writeHead(403,{'Content-Type':'application/json','Cache-Control':'private, no-store'});res.end('{"status":"closed"}');return;}
   const enabled=c.liveProviderDeliveryEnabled===true&&c.ownerLiveExecutionApproved===true&&!!c.providerDirectory&&liveAttemptPreflight({ownerExecutionApproved:true,balanceEvidence:c.balanceEvidence,deviceFlowVerified:c.liveDeviceFlowVerified,cleanupVerified:c.cleanupVerified,now:now()});
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'private, no-store'});res.end(JSON.stringify({status:'running',source:'DEVELOPMENT_GATEWAY',schemaFixtureEnabled:true,persistentEnrollmentEnabled:true,providerCallsEnabled:enabled,liveProgress:Object.fromEntries(Object.entries(liveProgress).filter(([key])=>['stage','httpStatus','lastHTTPStatus','lastHTTPStage','authCalls','searchCalls','detailCalls','identityVerified','tokenExpiresAt','tokenExpired','attemptId'].includes(key)))}));return;
  }
  const scope=req.headers['x-soulgolf-client-scope'];
  if(scope==='SCHEMA_FIXTURE')return schema(req,res);
  if(scope==='STRACKA_INTERNAL'){
   if(!scopedApprovalValid()||c.liveProviderDeliveryEnabled!==true||c.liveDeviceFlowVerified!==true||c.ownerLiveExecutionApproved!==true){res.writeHead(423,{'Content-Type':'application/json','Cache-Control':'private, no-store'});res.end('{"status":"live-delivery-closed","providerRequestMade":false}');return;}
   return live(req,res);
  }
  return legacy(req,res);
 };
 gateway.primeLive=primeLive;
 return gateway;
}
export async function startDevelopmentGateway(configPath){
 const c=JSON.parse(await readOwnerOnly(configPath));if(c.mode!=='synthetic-connection-only'||c.developmentProjectRef!=='rhkaerduobytsmezllpe'||!c.ownerId||!c.developmentPublishableKey||c.port!==443||!c.listenHost)throw Error('Development-only configuration required');
 const state=await lstat(c.directory);if(!state.isDirectory()||state.isSymbolicLink()||(state.mode&0o077)||state.uid!==process.getuid())throw Error('Private state required');
 const bytes=await readFile(new URL('./synthetic-course.json',import.meta.url)),receipt=JSON.parse(await readFile(new URL('./deployment/synthetic-fixture-source.json',import.meta.url),'utf8'));if(createHash('sha256').update(bytes).digest('hex')!==receipt.fixtureSHA256)throw Error('Fixture integrity unavailable');const fixture=JSON.parse(bytes);
 if(c.useRetainedSearchIdentity===true)c.retainedSearchIdentity=JSON.parse(await readOwnerOnly(join(c.directory,'live-progress-corrected-search.json')));
 const gateway=createDevelopmentGateway(c,{fixture,verifyMember:developmentMemberVerifier({publishableKey:c.developmentPublishableKey})});
 const server=createServer({key:await readOwnerOnly(c.tlsKeyFile),cert:await readOwnerOnly(c.tlsCertificateFile),minVersion:'TLSv1.2'},gateway);
 server.requestTimeout=35000;server.headersTimeout=10000;server.maxRequestsPerSocket=1;await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(c.port,c.listenHost,resolve);});
 if(c.primeApprovedSearchOnStart===true){const records=await readOwnerOnly(join(c.directory,'live-device-acceptance.json'));const accepted=JSON.parse(records);if(accepted.ownerPhysicalAcceptance!==true||accepted.enrollmentVerified!==true)throw Error('Owner device acceptance required');void gateway.primeLive().catch(()=>{});}
 const stop=()=>{server.close();server.closeAllConnections();};process.once('SIGTERM',stop);process.once('SIGINT',stop);return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){if(process.argv[2]!=='--start-owner-approved-development-gateway')process.exitCode=1;else try{await startDevelopmentGateway(process.argv[3]);}catch{process.stderr.write('Development gateway unavailable; details withheld.\n');process.exitCode=1;}}
