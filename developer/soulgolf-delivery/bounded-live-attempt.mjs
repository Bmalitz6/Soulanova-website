// Owner-operated bounded live-attempt composition. Importing never reads secrets or calls a provider.
// No licensed response leaves this process except through the approved transient device callback/stream.
import {mkdir,lstat,open} from 'node:fs/promises';
import {join} from 'node:path';
import {privateJSON,DeveloperAdapter} from './session4/adapter.mjs';
import {providerResponseMetadata} from './provider-response-metadata.mjs';
import {createOwnerDeliveryHandler} from './owner-delivery.mjs';
const HOST='https://api.golfintelligence.com';
export const OWNER_GEOMETRY_SCOPE='owner-geometry-verification-2026-11-15-0b720fb';
export const OTTERKILL_SEARCH=Object.freeze({keywords:'Otterkill',rows:5,offset:0});
async function seal(directory,name,attemptId){
 const s=await lstat(directory);if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077)||s.uid!==process.getuid())throw Error('Private existing accounting required');
 const target=join(directory,attemptId);await mkdir(target,{mode:0o700,recursive:true});const t=await lstat(target);if(t.isSymbolicLink()||!t.isDirectory()||(t.mode&0o077))throw Error('Private attempt directory required');
 const f=await open(join(target,name+'.json'),'wx',0o600);try{await f.writeFile(JSON.stringify({schema:1,operation:name,reservedBeforeNetwork:true,at:Date.now()}));await f.sync();}finally{await f.close();}const d=await open(target,'r');try{await d.sync();}finally{await d.close();}
}
const words=x=>typeof x==='string'?x.trim().replace(/&/g,' and ').replace(/\s+/g,' ').toLowerCase():'';
// Owner-verified official identity and established alternative; locality checks remain mandatory.
const otterkillAddress=x=>['100 otter road','100 otter rd'].includes(words(x));
const otterkillName=x=>words(x)==='the country club at otterkill'||/^otterkill (golf )?(and )?country club$/.test(words(x));
// Counts only: no returned names, identifiers, addresses or course records enter diagnostics.
export function identityDiagnostics(raw,{retainIdentity=false}={}){
 const rows=Array.isArray(raw?.data)?raw.data:[];const count=predicate=>rows.filter(predicate).length;
 const summary={dataShape:Array.isArray(raw?.data)?'array':raw?.data===null?'null':typeof raw?.data,rowCount:rows.length,
 nameMatches:count(v=>otterkillName(v?.name)),
 addressMatches:count(v=>otterkillAddress(v?.facility?.address?.address1)),cityMatches:count(v=>words(v?.facility?.address?.city)==='campbell hall'),
 regionMatches:count(v=>words(v?.facility?.address?.region)==='ny'),postalMatches:count(v=>/^10916(?:-\d{4})?$/.test(v?.facility?.address?.postalCode??'')),
 countryMatches:count(v=>words(v?.facility?.address?.countryCode)==='us'),activeMatches:count(v=>v?.isActive===true&&v?.facility?.isPermanantlyClosed!==true)};
 if(!retainIdentity)return summary;
 const text=v=>typeof v==='string'?v.slice(0,160).replace(/[\u0000-\u001f\u007f]/g,''):null;
 const candidates=rows.slice(0,5).map(v=>{const a=v?.facility?.address;const predicates={publicId:typeof v?.publicId==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(v.publicId),name:otterkillName(v?.name),address:otterkillAddress(a?.address1),city:words(a?.city)==='campbell hall',region:words(a?.region)==='ny',postal:/^10916(?:-\d{4})?$/.test(a?.postalCode??''),country:words(a?.countryCode)==='us',active:v?.isActive===true&&v?.facility?.isPermanantlyClosed!==true};const rejectionReasons=Object.entries(predicates).filter(([,ok])=>!ok).map(([key])=>key.toUpperCase()+'_MISMATCH');return{returnedName:text(v?.name),publicId:predicates.publicId?v.publicId:null,address1:text(a?.address1),city:text(a?.city),region:text(a?.region),postalCode:text(a?.postalCode),countryCode:text(a?.countryCode),isActive:v?.isActive===true,facilityClosed:v?.facility?.isPermanantlyClosed===true,predicates,match:rejectionReasons.length===0,rejectionReasons};});
 const matches=candidates.filter(c=>c.match).length;return{...summary,candidates,exactMatches:matches,outcome:!Array.isArray(raw?.data)||rows.length>5?'INVALID_SEARCH_SHAPE':matches===1?'EXACT_MATCH':matches>1?'AMBIGUOUS_MATCH':'NO_EXACT_MATCH'};
}

export function exactOtterkillIdentity(raw){
 if(!raw||!Array.isArray(raw.data)||raw.data.length>5)throw Error('Bounded documented search schema required');
 const matches=raw.data.filter(v=>{const a=v?.facility?.address;return typeof v?.publicId==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(v.publicId)&&otterkillName(v.name)&&words(a?.city)==='campbell hall'&&words(a?.region)==='ny'&&/^10916(?:-\d{4})?$/.test(a?.postalCode??'')&&otterkillAddress(a?.address1)&&words(a?.countryCode)==='us'&&v.isActive===true&&v.facility.isPermanantlyClosed!==true;});
 if(matches.length!==1)throw Error('Exactly one current Otterkill identity required; no paid call');
 const v=matches[0];return{publicId:v.publicId,name:v.name,city:'Campbell Hall',state:'NY',postalCode:'10916',address:'100 Otter Road',source:'searchCourseGroups',identityVerified:true};
}
// Owner-approved retained search identity only; no geometry/token reuse, no new course search.
export function identityFromRetainedSearch(e){
 const d=e?.identityDiagnostics;
 if(e?.attemptId!=='owner-corrected-search-2026-11-15-0cfc759'||e.lastHTTPStatus!==200||e.lastHTTPStage!=='SEARCH_RESPONSE'||e.authCalls!==1||e.searchCalls!==1||e.detailCalls!==0||d?.dataShape!=='array'||d.rowCount!==1||d.candidates?.length!==1)throw Error('Verified retained search evidence required');
 const v=d.candidates[0];const identity=exactOtterkillIdentity({data:[{name:v.returnedName,publicId:v.publicId,isActive:v.isActive,facility:{isPermanantlyClosed:v.facilityClosed,address:{address1:v.address1,city:v.city,region:v.region,postalCode:v.postalCode,countryCode:v.countryCode}}}]});
 return{...identity,identityEvidence:'AUTHORIZED_RETAINED_SEARCH_HTTP200'};
}
export function liveAttemptPreflight({ownerExecutionApproved=false,balanceEvidence,deviceFlowVerified=false,cleanupVerified=false,now=Date.now()}={}){
 const e=balanceEvidence;
 return ownerExecutionApproved===true&&deviceFlowVerified===true&&cleanupVerified===true&&e?.source==='owner-console'&&Number.isFinite(e.verifiedAt)&&e.verifiedAt<=now&&now-e.verifiedAt<=3600000&&Number.isFinite(e.availableCredits)&&e.availableCredits>=3&&e.combinedDetailPrice===3&&Number.isFinite(e.priorAttemptDebit)&&e.priorAttemptDebit>=0&&e.priorAttemptDebit<=3;
}
export async function prepareBoundedLiveAttempt({directory,approval,balanceEvidence,deviceFlowVerified=false,cleanupVerified=false,onOwnerLocalIdentity,onProgress=async()=>{},developmentProxy=false,attemptId='owner-live-once-2026-11-14',retainIdentityDiagnostics=false,detailOnlyEvidence=null,fetcher=fetch,now=Date.now}={}){
 if(!liveAttemptPreflight({ownerExecutionApproved:approval?.ownerExecutionApproved,balanceEvidence,deviceFlowVerified,cleanupVerified,now:now()})||typeof onOwnerLocalIdentity!=='function')throw Error('Exact live attempt blocked before authentication/search');
 if(!['owner-live-once-2026-11-14','owner-corrected-search-2026-11-15-0cfc759','owner-verified-detail-2026-11-15','owner-final-detail-2026-11-15-8b46313',OWNER_GEOMETRY_SCOPE].includes(attemptId))throw Error('Unapproved attempt scope');
 if(developmentProxy){const policy=await privateJSON(join(directory,'permission.json'));if(policy.developerServerCalls!==true)throw Error('Explicit owner Development proxy permission required');}
 const retainedIdentity=detailOnlyEvidence?identityFromRetainedSearch(detailOnlyEvidence):null;
 if((['owner-verified-detail-2026-11-15','owner-final-detail-2026-11-15-8b46313',OWNER_GEOMETRY_SCOPE].includes(attemptId))!==!!retainedIdentity)throw Error('Detail-only scope requires retained identity');
 if(['owner-final-detail-2026-11-15-8b46313',OWNER_GEOMETRY_SCOPE].includes(attemptId)&&retainedIdentity?.publicId!=='2FYFPX7Z')throw Error('Final authorization permits only2FYFPX7Z');
 const emitProgress=value=>onProgress({...value,attemptId});
 let target=null,authCalls=0,searchCalls=0,detailCalls=0,handlerCreated=false;
 const boundedFetch=async(url,options={})=>{
  const u=new URL(url);if(u.origin!==HOST||options.redirect!=='error'||options.cache!=='no-store')throw Error('Provider route/response policy denied');
  if(u.pathname==='/auth/authenticateToken'&&options.method==='POST'&&!u.search){if(authCalls)throw Error('Token exchange already attempted; no retry');authCalls=1;await seal(directory,'token-exchange',attemptId);}
  else if(u.pathname==='/courses/searchCourseGroups'&&options.method==='POST'&&!u.search){if(retainedIdentity)throw Error('No search permitted in detail-only scope');if(searchCalls)throw Error('Search already attempted; no pagination/retry');searchCalls=1;const b=JSON.parse(options.body);if(JSON.stringify(b)!==JSON.stringify(OTTERKILL_SEARCH))throw Error('Search scope denied');await seal(directory,'free-search',attemptId);}
  else if(u.pathname==='/courses/getCourseGroupDetail'&&options.method==='GET'&&target&&u.searchParams.size===1&&u.searchParams.get('PublicId')===target){if(detailCalls)throw Error('Combined detail already attempted; no retry');detailCalls=1;}
  else throw Error('Unapproved provider operation denied');
  let response;try{response=await fetcher(url,options);}catch{await emitProgress({stage:u.pathname==='/auth/authenticateToken'?'TOKEN_TRANSPORT_FAILED':u.pathname==='/courses/searchCourseGroups'?'SEARCH_TRANSPORT_FAILED':'DETAIL_TRANSPORT_FAILED',authCalls,searchCalls,detailCalls});throw Error('Bounded transport failed; no retry');}
  await emitProgress({stage:u.pathname==='/auth/authenticateToken'?'TOKEN_RESPONSE':u.pathname==='/courses/searchCourseGroups'?'SEARCH_RESPONSE':'DETAIL_RESPONSE',httpStatus:response.status,authCalls,searchCalls,detailCalls,...(u.pathname==='/courses/getCourseGroupDetail'?{providerResponse:providerResponseMetadata(response)}:{})});
  // Course response remains a stream; never read/parse/cache it on this host.
  if(u.pathname==='/courses/getCourseGroupDetail')return response;
  if(!response.ok)return response;
  let size=0;const chunks=[];for await(const chunk of response.body){size+=chunk.byteLength;if(size>128*1024){await response.body?.cancel().catch(()=>{});throw Error('Auth/search response bound exceeded');}chunks.push(chunk);}
  return new Response(Buffer.concat(chunks),{status:response.status,headers:response.headers});
 };
 const adapter=new DeveloperAdapter({directory,fetcher:boundedFetch,executionContext:'owner-local',now});
 try{
 await adapter.authenticate();await emitProgress({stage:'AUTHENTICATED',authCalls,searchCalls,detailCalls});
 let identity=retainedIdentity;
 if(!identity){
 let raw=await adapter.request('/courses/searchCourseGroups',{method:'POST',headers:{Authorization:'Bearer '+adapter.bearer,'Content-Type':'application/json'},body:JSON.stringify(OTTERKILL_SEARCH)});
 await emitProgress({stage:'IDENTITY_REVIEW',authCalls,searchCalls,detailCalls,attemptId,identityDiagnostics:identityDiagnostics(raw,{retainIdentity:retainIdentityDiagnostics})});
 try{identity=exactOtterkillIdentity(raw);}catch{await emitProgress({stage:'IDENTITY_NOT_VERIFIED',authCalls,searchCalls,detailCalls,identityDiagnostics:identityDiagnostics(raw,{retainIdentity:retainIdentityDiagnostics})});throw Error('Exact identity not verified; no paid request');}raw=null;
 }
 target=identity.publicId;
 // Only a secure owner/device consumer may receive identity. Never tool output/logs/disk.
 await onOwnerLocalIdentity(identity);identity=null;await emitProgress({stage:'EXACT_OTTERKILL_VERIFIED',identityVerified:true,authCalls,searchCalls,detailCalls,tokenExpiresAt:adapter.expiresAt});
 return{
  // Mount only after the actual installation/session verifier and exact immutable grant are supplied.
  createDeviceHandler({ownerId,installationPublicKey,verifyMember,grantId,installationScopeHash,deliveryUntil}){
   if(handlerCreated)throw Error('One immutable device handler only');
   if(!/^[A-Za-z0-9_-]{1,150}$/.test(grantId??'')||!Number.isFinite(deliveryUntil)||deliveryUntil<=now()||deliveryUntil>adapter.expiresAt)throw Error('Live installation/grant unavailable or token would require another exchange');
   handlerCreated=true;
   const gate={separatelyApproved:true,usageReconciled:true,ownerLocalMethodPermitted:true,transientDeviceDisplayPermitted:true,noAITransfer:true,serverPersistence:false,devicePersistence:false,maximumCredits:3,installationScopeHash,grantId,publicId:target,deliveryUntil};
   return createOwnerDeliveryHandler({developmentApproved:true,developmentProjectRef:'rhkaerduobytsmezllpe',approval:gate,ownerId,installationPublicKey,verifyMember,adapter,account:async event=>emitProgress({stage:event.outcome==='forwarded'?'DETAIL_FORWARDED':'DETAIL_UNCERTAIN',authCalls,searchCalls,detailCalls,billingConfirmed:false,streamedBytes:event.streamedBytes,streamComplete:event.streamComplete}),now});
  },
  deadline(){return adapter.expiresAt;},
  status(){return{identityVerified:true,tokenExchanges:authCalls,freeSearches:searchCalls,combinedDetailAttempts:detailCalls,billingConfirmed:false,courseDataPersisted:false};},
  dispose(){target=null;adapter.bearer=null;adapter.expiresAt=0;},
 };
 }catch(error){adapter.bearer=null;adapter.expiresAt=0;throw error;}
}
