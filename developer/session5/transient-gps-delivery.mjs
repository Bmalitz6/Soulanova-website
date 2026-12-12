// Native TLS forwarding only. Never writes, decodes, normalizes or logs licensed bodies.
import {open,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {gzipSync} from 'node:zlib';
import {syntheticGPS,syntheticCourseGPS18,SYNTHETIC_COURSE_18} from './gps-synthetic-fixtures.mjs';
export const OTTERKILL_GPS='https://api.golfintelligence.com/courses/getCourseGroupGPS?PublicId=2FYFPX7Z';
export const DELIVERY_ROUTE='/session5/otterkill-gps-once';
export const NO_STORE=Object.freeze({'Cache-Control':'private, no-store, max-age=0','CDN-Cache-Control':'no-store','Surrogate-Control':'no-store','Pragma':'no-cache','Expires':'0','X-Content-Type-Options':'nosniff','Vary':'Authorization, X-SoulGolf-Session'});
const hash=x=>createHash('sha256').update(x).digest('hex');
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(x);
const sameSelection=(a,b)=>['sourceLayoutIndex','sourceLayoutId','holeId','holeNumber'].every(k=>a?.[k]===b?.[k]);
export function selectionValid(s) {return !!s&&Object.keys(s).sort().join(',')==='holeId,holeNumber,sourceLayoutId,sourceLayoutIndex'&&Number.isInteger(s.sourceLayoutIndex)&&s.sourceLayoutIndex>=0&&s.sourceLayoutIndex<64&&(s.sourceLayoutId===null||id(s.sourceLayoutId)||Number.isSafeInteger(s.sourceLayoutId))&&Number.isSafeInteger(s.holeId)&&s.holeId>0&&s.holeNumber===1;}
export function activationFailures(g,now=Date.now(),scope={publicId:'2FYFPX7Z',endpoint:OTTERKILL_GPS}) {
  const failures=[];
  const syntheticV2=scope.sourceClass==='SCHEMA_FIXTURE'&&g?.developmentPolicyVersion===2;
  if(g?.developmentPolicyVersion===2&&!syntheticV2)failures.push('V2_EXTENSION_SYNTHETIC_ONLY');
  if(g?.ownerApproved!==true||g?.maximumRequests!==1||g?.maximumCredits!==(syntheticV2?0:3)||g?.publicId!==scope.publicId||g?.endpoint!==scope.endpoint||!id(g?.grantId))failures.push('FRESH_ONE_REQUEST_OWNER_APPROVAL');
  if(syntheticV2){if(g.accountPriceCredits!==0||g.priceSource!=='synthetic-no-charge'||!id(g.enrollmentId)||!id(g.sessionId))failures.push('SYNTHETIC_V2_SCOPE');}
  else if(!Number.isInteger(g?.accountPriceCredits)||g.accountPriceCredits<1||g.accountPriceCredits>3||g?.priceSource!=='owner-current-account-specific-confirmation'||!Number.isFinite(g?.priceConfirmedAt)||g.priceConfirmedAt>now||now-g.priceConfirmedAt>1800000)failures.push('CURRENT_ACCOUNT_PRICE_WITHIN_THREE');
  for(const key of ['licenseDisplayEvidence','licenseForwardingEvidence','adapterReadyEvidence','nativeDecodeParityEvidence','transportReviewEvidence','selectionReviewEvidence','coordinateReviewEvidence'])if(typeof g?.[key]!=='string'||!g[key].trim()||g[key].length>300)failures.push(key.toUpperCase());
  if(g?.serverPersistence!==false||g?.devicePersistence!==false||g?.noAITransfer!==true)failures.push('TRANSIENT_ONLY_POLICY');
  if(!selectionValid(g?.selection))failures.push('EXPLICIT_REVIEWED_LAYOUT_HOLE_ONE');
  if(!id(g?.memberScope)||!id(g?.installationScope)||!/^[a-f0-9]{64}$/.test(g?.clientCertificateSHA256??''))failures.push('BOUND_NATIVE_ENROLLMENT');
  if(!Number.isFinite(g?.approvedAt)||g.approvedAt>now||!Number.isFinite(g?.expiresAt)||g.expiresAt<=now||g.expiresAt<=g.approvedAt||g.expiresAt-g.approvedAt>(syntheticV2?28800000:1800000)||!Number.isFinite(g?.displayUntil)||g.displayUntil<=now||g.displayUntil>g.expiresAt)failures.push('ORIGINAL_APPROVAL_DISPLAY_EXPIRY');
  return failures;
}
async function save(path,entry){const f=await open(path,'wx',0o600);try{await f.writeFile(JSON.stringify(entry,null,2)+'\n');await f.sync();}finally{await f.close();}}
export async function reserveDelivery(dir,g,now=Date.now()){
  const s=await lstat(dir);if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077))throw Error('PRIVATE_LEDGER_DIRECTORY');
  // Fixed demo seal across restarts/grant IDs; do not delete or create a new directory.
  await save(join(dir,'otterkill-delivery-attempt.json'),{schema:1,reservedAt:now,publicId:g.publicId,endpoint:g.endpoint,grantSHA256:hash(g.grantId),selectionSHA256:hash(JSON.stringify(g.selection)),maximumCredits:g.maximumCredits,expectedCredits:g.accountPriceCredits,maximumRequests:1,expiresAt:g.expiresAt,state:'reserved-before-auth-no-retry',providerEnforcedBillingCap:false});
}
function peerHash(req){const raw=req.socket?.getPeerCertificate?.()?.raw;return Buffer.isBuffer(raw)?hash(raw):null;}
export function createGPSDeliveryHandler(deps){return createScopedHandler({...deps,scope:{publicId:'2FYFPX7Z',endpoint:OTTERKILL_GPS,sourceClass:'STRACKA_INTERNAL'}});}
export const SYNTHETIC_GPS='https://synthetic.invalid/courses/getCourseGroupGPS?PublicId=SYNTHETIC-OTTERKILL';
export function createSyntheticGPSDeliveryHandler(deps){
  if(deps?.grant?.publicId!=='SYNTHETIC-OTTERKILL'||deps.grant.endpoint!==SYNTHETIC_GPS||!id(deps.grant.memberScope)||!id(deps.grant.installationScope)||!deps.grant.grantId?.startsWith('SYNTHETIC-'))throw Error('SYNTHETIC_SCOPE_REQUIRED');
  if(deps.grant.syntheticFixture!==undefined&&(deps.grant.developmentPolicyVersion!==2||deps.grant.syntheticFixture!==SYNTHETIC_COURSE_18))throw Error('EXPLICIT_SYNTHETIC_FIXTURE_REQUIRED');
  const f=deps.grant.syntheticFixture===SYNTHETIC_COURSE_18?syntheticCourseGPS18():syntheticGPS();f.raw.publicId='SYNTHETIC-OTTERKILL';f.raw.data=gzipSync(Buffer.from(JSON.stringify(f.raw.gpsItems))).toString('base64');f.raw.gpsItems=null;
  // Caller cannot inject a live adapter, URL or payload. No network/credential code here.
  const adapter={authenticate:async()=>{adapter.bearer='SYNTHETIC';adapter.expiresAt=(deps.now?.()??Date.now())+60000;},fetcher:async()=>new Response(JSON.stringify(f.raw),{headers:{'content-type':'application/json'}})};
  return createScopedHandler({...deps,createAdapter:async()=>adapter,scope:{publicId:'SYNTHETIC-OTTERKILL',endpoint:SYNTHETIC_GPS,sourceClass:'SCHEMA_FIXTURE'}});
}
function createScopedHandler({grant,dir,authorize,isCurrent,subscribeRevocation,createAdapter,verifyDeviceEnrollment=null,scope,now=Date.now,monotonicNow=()=>performance.now()}){
  let used=false;
  return async function handler(req,res){
    const send=(code)=>{if(!res.headersSent&&!res.destroyed&&!res.writableEnded){res.writeHead(code,{'Content-Type':'application/json',...NO_STORE});res.end(JSON.stringify({status:'unavailable',retry:false}));}};
    let reserved=false,dispatched=false,adapter,upstream,controller,timer,unsubscribe,binding;let bytes=0;const started=now(),mono=monotonicNow();
    const receipt={schema:1,publicId:scope.publicId,sourceClass:scope.sourceClass,maximumCredits:grant?.maximumCredits??3,expectedCredits:scope.sourceClass==='SCHEMA_FIXTURE'?0:grant?.accountPriceCredits??null,actualCreditsConsumed:0,debitStatus:'NOT_DISPATCHED',automaticRetries:0,rawPayloadSaved:false,outcome:'blocked',requestAt:null,httpStatus:null,bytesForwarded:0};
    const close=()=>{if(!res.writableEnded)controller?.abort();};
    try{
      if(req.method!=='POST'||req.url!==DELIVERY_ROUTE){send(404);return;}
      if(activationFailures(grant,now(),scope).length){send(423);return;}
      if(grant.developmentPolicyVersion===2&&(typeof verifyDeviceEnrollment!=='function'||!await verifyDeviceEnrollment(grant,now()))){send(403);return;}
      if(req.socket?.encrypted!==true||req.socket.authorized!==true||peerHash(req)!==grant.clientCertificateSHA256||req.headers.origin||req.headers['sec-fetch-mode']){send(403);return;}
      if(used){send(409);return;}
      if(![authorize,isCurrent,subscribeRevocation,createAdapter].every(x=>typeof x==='function')){send(423);return;}
      let body='';for await(const chunk of req){body+=chunk.toString('utf8');if(Buffer.byteLength(body)>2048)throw Error('REQUEST_BOUND');}
      let input;try{input=JSON.parse(body);}catch{send(400);return;}finally{body=null;}
      if(!input||Object.keys(input).sort().join(',')!=='publicId,requestId,selection'||input.publicId!==grant.publicId||!id(input.requestId)||!selectionValid(input.selection)||!sameSelection(input.selection,grant.selection)){send(400);return;}
      binding=await authorize(req,{grantId:grant.grantId,publicId:grant.publicId,selection:grant.selection});
      if(binding?.authorized!==true||binding.memberScope!==grant.memberScope||binding.installationScope!==grant.installationScope||binding.grantId!==grant.grantId||!Number.isFinite(binding.expiresAt)||binding.expiresAt<=now()||!await isCurrent(binding)){send(403);return;}
      if(used){send(409);return;}if(req.aborted||res.destroyed)return;used=true;
      await reserveDelivery(dir,grant,now());reserved=true;
      controller=new AbortController();const until=Math.min(grant.displayUntil,grant.expiresAt,binding.expiresAt);
      timer=setTimeout(()=>controller.abort(),Math.max(1,Math.min(30000,until-now())));timer.unref?.();
      res.once('close',close);req.once('aborted',close);
      unsubscribe=subscribeRevocation(binding,()=>controller.abort());if(typeof unsubscribe!=='function')throw Error('REVOCATION_SUBSCRIPTION_REQUIRED');
      const current=async()=>{if(controller.signal.aborted||now()<started||now()>=until||monotonicNow()-mono>=Math.min(30000,until-started)||!await isCurrent(binding)||(grant.developmentPolicyVersion===2&&!await verifyDeviceEnrollment(grant,now())))throw Error('EXPIRED_OR_REVOKED');};
      await current();adapter=await createAdapter();await adapter.authenticate();await current();
      if(!adapter.bearer||!Number.isFinite(adapter.expiresAt)||adapter.expiresAt<=now()||activationFailures(grant,now(),scope).length)throw Error('AUTH_OR_APPROVAL_UNAVAILABLE');
      receipt.requestAt=now();receipt.actualCreditsConsumed=null;receipt.debitStatus='PENDING_UNKNOWN_ASYNCHRONOUS_POSTING';
      // Persist dispatch intent separately before network; crashes never permit a replay.
      await save(join(dir,'otterkill-delivery-dispatch.json'),{requestAt:receipt.requestAt,endpoint:scope.endpoint,maximumRequests:1,expectedCredits:receipt.expectedCredits,state:'dispatch-intent-no-retry'});
      dispatched=true;
      upstream=await adapter.fetcher(scope.endpoint,{method:'GET',headers:{Authorization:'Bearer '+adapter.bearer,Accept:'application/json','Cache-Control':'no-cache, no-store',Pragma:'no-cache'},redirect:'error',cache:'no-store',signal:controller.signal});
      receipt.httpStatus=upstream.status;receipt.responseAt=now();
      for(const k of ['x-request-id','request-id','x-correlation-id','traceparent']){const v=upstream.headers.get(k);if(v&&v.length<=256)receipt[k+'-sha256']=hash(v);}
      if(!upstream.ok||!/^application\/json\b/i.test(upstream.headers.get('content-type')??'')||Number(upstream.headers.get('content-length'))>8*1024*1024)throw Error('UPSTREAM_UNAVAILABLE');
      await current();
      // TLS-authenticated envelope. Device must independently validate payload identity/selection.
      const envelope={schemaVersion:'soulgolf.gps-delivery.v1',sourceClass:scope.sourceClass,publicId:grant.publicId,endpoint:'/courses/getCourseGroupGPS',selection:grant.selection,binding:{memberScope:grant.memberScope,installationScope:grant.installationScope,grantScope:grant.grantId},fetchedAt:receipt.requestAt,displayUntil:until,contractCommit:'19ffb90f05d983eac16194dc87e494bcfdfe38ce',parserCommit:'cbe43755dbffd68a60da860b4db34f17d78e4e88',devicePersistence:false,serverPersistence:false};
      res.writeHead(200,{'Content-Type':'application/json',...NO_STORE,'X-SoulGolf-Envelope':Buffer.from(JSON.stringify(envelope)).toString('base64'),'X-SoulGolf-Device-Persistence':'disabled'});
      async function* chunks(){for await(const chunk of upstream.body){await current();bytes+=chunk.byteLength;if(bytes>8*1024*1024)throw Error('BODY_BOUND');yield chunk;}await current();}
      await pipeline(Readable.from(chunks()),res,{signal:controller.signal});receipt.outcome='streamed-to-native-not-rendering-acceptance';
    }catch{receipt.outcome=reserved?'stopped-or-uncertain-no-retry':'blocked-before-reservation';if(res.headersSent)res.destroy();else send(503);}
    finally{
      clearTimeout(timer);controller?.abort();try{if(typeof unsubscribe==='function')unsubscribe();}catch{}res.off('close',close);req.off('aborted',close);
      try{await upstream?.body?.cancel();}catch{}
      if(adapter){adapter.bearer=null;adapter.expiresAt=0;}upstream=adapter=null;
      if(reserved){receipt.bytesForwarded=bytes;receipt.finishedAt=now();if(scope.sourceClass==='SCHEMA_FIXTURE'){receipt.actualCreditsConsumed=0;receipt.debitStatus='SYNTHETIC_NO_CHARGE';}else if(!dispatched&&receipt.requestAt===null){receipt.actualCreditsConsumed=0;receipt.debitStatus='NOT_DISPATCHED';}await save(join(dir,'otterkill-delivery-result.json'),receipt);}
    }
  };
}
