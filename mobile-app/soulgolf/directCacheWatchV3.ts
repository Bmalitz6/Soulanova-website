import {AppState, NativeModules, Platform} from 'react-native';
import {ownerFieldTestEnabled} from './ownerFieldTest';

/** Session 5 V3 metadata authorization. Licensed rows never enter this module's
 * issuer request; native code reads them from the authenticated encrypted cache
 * only after this authorization has been verified. */
export const DIRECT_CACHE_WATCH_V3 = 'soulgolf.scorecard-watch.authorization.v3' as const;
export const DIRECT_CACHE_WATCH_MESSAGE_V3 = 'soulgolf.watch.scorecard.v3' as const;
export const DIRECT_CACHE_WATCH_V3_BUILD_GATE = ownerFieldTestEnabled && process.env.EXPO_PUBLIC_SOULGOLF_WATCH_DIRECT_CACHE_V3_ENABLED === 'true'
  ? 'soulgolf.direct-cache-watch-v3.owner-development-enabled'
  : 'soulgolf.direct-cache-watch-v3.disabled';
export const PROFILE_RENEWAL_BUILD_GATE = ownerFieldTestEnabled && process.env.EXPO_PUBLIC_SOULGOLF_PROFILE_RENEWAL_ENABLED === 'true'
  ? 'soulgolf.profile-renewal.owner-development-enabled'
  : 'soulgolf.profile-renewal.disabled';
export type SignedV3Envelope = Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;
export type DirectCacheV3Context = Readonly<{
  memberScope:string; phoneInstallationScope:string; phoneCertificateSHA256:string;
  watchInstallationScope:string; pairingBindingSHA256:string; pairGeneration:number; pairRevision:number;
  roundId:string; roundRevision:number; sequence:number; courseId:string; teeId:string; holesSnapshotSHA256:string;
  sourcePermissionSHA256:string; sourceAcquisitionSHA256:string; sourceNormalizedSHA256:string;
  sourceFetchedAt:number; sourceExpiresAt:number; sourceAccessValidUntil:number; providerId:'STRACKA_GI';
  sourceAccessSchemaVersion:'soulgolf.course-cache-access.v2'; sourceAccessSHA256:string; sourceAccessSignerKeyId:string;
  entitlementRevision:number; providerUpdateRevision:number;
  pairValidUntil:number; roundValidUntil:number; entitlementAccessUntil:number; issuedAt:number; expiresAt:number;
}>;
type NativeV3 = {
  deviceCacheRenewV3Profile?:(input:{memberId:string;roundId:string;roundRevision:number;courseId:string;teeId:string;holesSnapshotSHA256:string;accessToken:string})=>Promise<{status:'verified'}>;
  deviceCacheWatchV3Snapshot?:(input:{memberId:string;courseId:string;teeId:string})=>Promise<{holesSnapshotSHA256:string}>;
  deviceCacheWatchV3Challenge?:(input:{memberId:string;roundId:string;roundRevision:number;courseId:string;teeId:string;holesSnapshotSHA256:string;accessToken:string})=>Promise<SignedV3Envelope>;
  deviceCacheVerifyWatchV3Challenge?:(input:{memberId:string;roundId:string;roundRevision:number;courseId:string;teeId:string;holesSnapshotSHA256:string;signedChallenge:SignedV3Envelope})=>Promise<boolean>;
  deviceCacheCreateWatchV3Proof?:(input:{memberId:string;roundId:string;roundRevision:number;courseId:string;teeId:string;holesSnapshotSHA256:string;signedChallenge:SignedV3Envelope})=>Promise<SignedV3Envelope>;
  deviceCacheAuthorizeWatchV3?:(input:{memberId:string;roundId:string;roundRevision:number;accessToken:string;signedChallenge:SignedV3Envelope;phoneProof:SignedV3Envelope})=>Promise<{signedAuthorization:SignedV3Envelope;context:DirectCacheV3Context}>;
  deviceCacheVerifyWatchV3Authorization?:(input:{memberId:string;roundId:string;roundRevision:number;courseId:string;teeId:string;holesSnapshotSHA256:string;signedAuthorization:SignedV3Envelope;context:DirectCacheV3Context})=>Promise<boolean>;
  deviceCacheSendAuthorizedWatchV3?:(input:{memberId:string;roundId:string;courseId:string;teeId:string;holesSnapshotSHA256:string;signedAuthorization:SignedV3Envelope;phoneProof:SignedV3Envelope;context:DirectCacheV3Context})=>Promise<{accepted:boolean;reason?:string;result?:string;sequence?:number;authorizationId?:string;holesSnapshotSHA256?:string;courseId?:string;teeId?:string;receivedAt?:number}>;
};
export type DirectCacheV3Input=Readonly<{
  memberId:string;accessToken?:string;roundId:string;roundRevision:number;courseId:string;teeId:string;holesSnapshotSHA256:string;
  currentMember:()=>string|null;currentRound:()=>string|null;currentSelection:()=>boolean;
}>;
export type DirectCacheV3Result=Readonly<{accepted:boolean;stage:string;reason?:string;holes?:number}>;
type V3Stage='feature_gate_rejected'|'round_preflight_rejected'|'native_bridge_missing'|'authorization_preflight_started'|'cache_snapshot_verified'|'profile_or_challenge_call_started'|'profile_or_challenge_call_returned'|'challenge_verified'|'phone_proof_created'|'authorization_call_started'|'authorization_call_returned'|'authorization_verified'|'watch_send_call_started'|'watch_send_call_returned'|'client_flow_failed';
type Adapters={native?:NativeV3;verifyChallenge?:(v:SignedV3Envelope)=>Promise<boolean>;onStage?:(stage:V3Stage,code:string,route:'profile_renewal'|'watch_authorization'|'none',httpStatus?:number)=>void};
const stage=(adapters:Adapters,name:V3Stage,code:string=name,route:'profile_renewal'|'watch_authorization'|'none'='none',httpStatus?:number)=>{try{adapters.onStage?.(name,code,route,httpStatus);}catch{}};

/** Ensure the existing enrolled device has a current signed metadata profile/session.
 * This request is independent of Watch delivery and never authorizes or sends a packet. */
export async function ensureDevelopmentV3Profile(input:DirectCacheV3Input,adapters:Adapters={}):Promise<{ready:boolean;reason?:string}>{
  if(PROFILE_RENEWAL_BUILD_GATE!=='soulgolf.profile-renewal.owner-development-enabled')return{ready:false,reason:'profile-renewal-disabled'};
  if(Platform.OS!=='ios'||!safeId(input.memberId)||!safeId(input.roundId)||!safeId(input.courseId)||!safeId(input.teeId)||
     !HASH.test(input.holesSnapshotSHA256)||!Number.isSafeInteger(input.roundRevision)||input.roundRevision<0||
     !input.accessToken||input.accessToken.length>16_384||input.currentMember()!==input.memberId||input.currentRound()!==input.roundId||!input.currentSelection()){
    stage(adapters,'round_preflight_rejected','profile_renewal_context_invalid','profile_renewal');return{ready:false,reason:'profile-renewal-context-invalid'};
  }
  const api=adapters.native??native();
  if(!api?.deviceCacheRenewV3Profile){stage(adapters,'native_bridge_missing','profile_renewal_native_method_missing','profile_renewal');return{ready:false,reason:'profile-renewal-unavailable'};}
  stage(adapters,'profile_or_challenge_call_started','profile_renewal_started','profile_renewal');
  try{
    const result=await api.deviceCacheRenewV3Profile({memberId:input.memberId,roundId:input.roundId,roundRevision:input.roundRevision,
      courseId:input.courseId,teeId:input.teeId,holesSnapshotSHA256:input.holesSnapshotSHA256,accessToken:input.accessToken});
    if(result?.status!=='verified'){stage(adapters,'client_flow_failed','profile_renewal_response_invalid','profile_renewal');return{ready:false,reason:'profile-renewal-unverified'};}
    stage(adapters,'profile_or_challenge_call_returned','profile_renewal_verified','profile_renewal');return{ready:true};
  }catch{
    stage(adapters,'client_flow_failed','profile_renewal_failed','profile_renewal');return{ready:false,reason:'profile-renewal-unavailable'};
  }
}

const HASH=/^[a-f0-9]{64}$/;
const BASE64=/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const native=()=>NativeModules.SoulGolfTransientModule as NativeV3|undefined;
const safeId=(v:string)=>typeof v==='string'&&v.length>0&&v.length<=150&&!/[\u0000-\u001f]/.test(v);
const safeTime=(v:unknown):v is number=>Number.isSafeInteger(v)&&(v as number)>=0;
const exact=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).sort().join(',')===[...keys].sort().join(',');

/** Exact-key, binding and deadline checks are repeated natively before either
 * signing or sending. This is intentionally not a replacement for signature
 * verification. */
export function inspectDirectCacheV3Authorization(value:unknown,context:DirectCacheV3Context,now=Date.now()):boolean{
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const e=value as Record<string,unknown>;
  if(!exact(e,['algorithm','payloadBase64','signatureBase64'])||e.algorithm!=='ECDSA-SHA256'||typeof e.payloadBase64!=='string'||e.payloadBase64.length>32768||!BASE64.test(e.payloadBase64)||typeof e.signatureBase64!=='string'||e.signatureBase64.length===0||e.signatureBase64.length>512||!BASE64.test(e.signatureBase64))return false;
  try{
    const raw=atob(e.payloadBase64);if(!raw||raw.length>16384||btoa(raw)!==e.payloadBase64)return false;
    const json=Array.from(raw,c=>`%${c.charCodeAt(0).toString(16).padStart(2,'0')}`).join('');
    const p=JSON.parse(decodeURIComponent(json)) as Record<string,unknown>;
    const keys=['schemaVersion','memberScope','phoneInstallationScope','phoneCertificateSHA256','watchInstallationScope','pairingBindingSHA256','pairGeneration','pairRevision','roundId','roundRevision','sequence','courseId','teeId','holeCount','holesSnapshotSHA256','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256','sourceFetchedAt','sourceExpiresAt','sourceAccessValidUntil','sourceAccessSchemaVersion','sourceAccessSHA256','sourceAccessSignerKeyId','providerId','entitlementRevision','providerUpdateRevision','pairValidUntil','roundValidUntil','entitlementAccessUntil','issuedAt','expiresAt','dataTransferMode','watchPersistence','serverCourseDataPersistence','providerRequests','paidRequestsAuthorized'];
    if(!exact(p,keys)||p.schemaVersion!==DIRECT_CACHE_WATCH_V3||p.dataTransferMode!=='paired-phone-direct-volatile'||p.providerId!=='STRACKA_GI'||p.holeCount!==18||p.watchPersistence!==false||p.serverCourseDataPersistence!==false||p.providerRequests!==0||p.paidRequestsAuthorized!==0)return false;
    if(!['memberScope','phoneInstallationScope','watchInstallationScope','roundId','courseId','teeId'].every(k=>typeof p[k]==='string'&&safeId(p[k] as string)))return false;
  if(!['phoneCertificateSHA256','pairingBindingSHA256','holesSnapshotSHA256','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256','sourceAccessSHA256','sourceAccessSignerKeyId'].every(k=>typeof p[k]==='string'&&HASH.test(p[k] as string)))return false;
    if(p.sourceAccessSchemaVersion!=='soulgolf.course-cache-access.v2')return false;
    if(!['pairGeneration','pairRevision','sequence','roundRevision','entitlementRevision','providerUpdateRevision'].every(k=>Number.isSafeInteger(p[k])&&(p[k] as number)>=0))return false;
    if(!['sourceFetchedAt','sourceExpiresAt','sourceAccessValidUntil','pairValidUntil','roundValidUntil','entitlementAccessUntil','issuedAt','expiresAt'].every(k=>safeTime(p[k])))return false;
    const issuedAt=p.issuedAt as number,sourceFetchedAt=p.sourceFetchedAt as number,expiresAt=p.expiresAt as number;
    const deadlines=[p.sourceExpiresAt,p.sourceAccessValidUntil,p.pairValidUntil,p.roundValidUntil,p.entitlementAccessUntil] as number[];
    if(issuedAt>now+5000||sourceFetchedAt>issuedAt||expiresAt<=now||expiresAt!==Math.min(...deadlines))return false;
    return (['memberScope','phoneInstallationScope','phoneCertificateSHA256','watchInstallationScope','pairingBindingSHA256','pairGeneration','pairRevision','roundId','roundRevision','sequence','courseId','teeId','holesSnapshotSHA256','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256','sourceFetchedAt','sourceExpiresAt','sourceAccessValidUntil','providerId','sourceAccessSchemaVersion','sourceAccessSHA256','sourceAccessSignerKeyId','entitlementRevision','providerUpdateRevision','pairValidUntil','roundValidUntil','entitlementAccessUntil'] as const).every(k=>p[k]===context[k])&&p.expiresAt===context.expiresAt;
  }catch{return false;}
}

const consumed=new Set<string>();
export type PreparedDirectCacheV3=Readonly<{
  memberId:string;roundId:string;roundRevision:number;courseId:string;teeId:string;holesSnapshotSHA256:string;
  sequence:number;expiresAt:number;signedAuthorization:SignedV3Envelope;phoneProof:SignedV3Envelope;context:DirectCacheV3Context;
}>;
type NativeReady={api:NativeV3;current:()=>boolean};
function directCacheReady(input:DirectCacheV3Input,adapters:Adapters):NativeReady|DirectCacheV3Result{
  const current=()=>input.currentMember()===input.memberId&&input.currentRound()===input.roundId&&input.currentSelection();
  if(DIRECT_CACHE_WATCH_V3_BUILD_GATE!=='soulgolf.direct-cache-watch-v3.owner-development-enabled'){stage(adapters,'feature_gate_rejected','v3_gate_off');return{accepted:false,stage:'feature-gate',reason:'watch-direct-cache-v3-disabled'};}
  if(Platform.OS!=='ios'||!safeId(input.memberId)||!safeId(input.roundId)||!safeId(input.courseId)||!safeId(input.teeId)||!HASH.test(input.holesSnapshotSHA256)||!Number.isSafeInteger(input.roundRevision)||input.roundRevision<0||!current()){stage(adapters,'round_preflight_rejected','round_or_selection_invalid');return{accepted:false,stage:'active-round',reason:'member-round-or-selection-invalid'};}
  const api=adapters.native??native();
  if(!api?.deviceCacheWatchV3Snapshot||!api.deviceCacheWatchV3Challenge||!api.deviceCacheVerifyWatchV3Challenge||!api.deviceCacheCreateWatchV3Proof||!api.deviceCacheAuthorizeWatchV3||!api.deviceCacheVerifyWatchV3Authorization||!api.deviceCacheSendAuthorizedWatchV3){stage(adapters,'native_bridge_missing','native_v3_method_missing');return{accepted:false,stage:'native-v3-issuer',reason:'metadata-only-v3-issuer-bridge-unavailable'};}
  return{api,current};
}
function currentFailure():DirectCacheV3Result{return{accepted:false,stage:'active-round',reason:'member-round-or-selection-invalid'};}
function mappedFailure(error:unknown,stage='direct-cache-v3'):DirectCacheV3Result{
  const code=error&&typeof error==='object'&&'code'in error?String((error as {code?:unknown}).code??''):'';
  const reason:Record<string,string>={GOLF_WATCH_V3_SERVICE_UNAVAILABLE:'authorization-service-unavailable',GOLF_WATCH_V3_AUTH_REQUIRED:'authenticated-session-required',GOLF_WATCH_V3_SOURCE_EXPIRED:'source-authorization-expired',GOLF_WATCH_V3_SOURCE_REJECTED:'source-evidence-invalid'};
  return{accepted:false,stage,reason:reason[code]??'challenge-proof-authorization-or-direct-delivery-failed'};
}
/** Performs the authenticated challenge/proof/authorization phase before checking
 * Watch reachability. The result contains metadata only and is held in memory for
 * same-authorization retries until its signed deadline. */
export async function prepareDirectCacheWatchV3(input:DirectCacheV3Input,adapters:Adapters={}):Promise<{prepared:PreparedDirectCacheV3}|DirectCacheV3Result>{
  const ready=directCacheReady(input,adapters);if('accepted'in ready)return ready;
  const {api,current}=ready;
  stage(adapters,'authorization_preflight_started','authorization_flow_started');
  try{
    if(!input.accessToken){stage(adapters,'client_flow_failed','access_token_missing');return{accepted:false,stage:'authentication',reason:'authenticated-session-required'};}
    const nativeDigest=await api.deviceCacheWatchV3Snapshot!({memberId:input.memberId,courseId:input.courseId,teeId:input.teeId});
    if(!HASH.test(nativeDigest.holesSnapshotSHA256)||nativeDigest.holesSnapshotSHA256!==input.holesSnapshotSHA256||!current()){stage(adapters,'client_flow_failed','cache_selection_or_digest_mismatch');return{accepted:false,stage:'verified-cache',reason:'native-cache-selection-or-digest-mismatch'};}
    stage(adapters,'cache_snapshot_verified','cache_digest_verified');
    stage(adapters,'profile_or_challenge_call_started','challenge_native_call','watch_authorization');
    const challenge=await api.deviceCacheWatchV3Challenge!({memberId:input.memberId,roundId:input.roundId,roundRevision:input.roundRevision,courseId:input.courseId,teeId:input.teeId,holesSnapshotSHA256:input.holesSnapshotSHA256,accessToken:input.accessToken});
    stage(adapters,'profile_or_challenge_call_returned','challenge_native_call_returned','watch_authorization');
    const challengeVerified=await api.deviceCacheVerifyWatchV3Challenge!({memberId:input.memberId,roundId:input.roundId,roundRevision:input.roundRevision,courseId:input.courseId,teeId:input.teeId,holesSnapshotSHA256:input.holesSnapshotSHA256,signedChallenge:challenge});
    if(!current()||AppState.currentState!=='active'||challengeVerified!==true||(adapters.verifyChallenge&&!(await adapters.verifyChallenge(challenge)))){stage(adapters,'client_flow_failed','challenge_verification_or_lifecycle_rejected');return{accepted:false,stage:'challenge-verification',reason:'challenge-untrusted-or-selection-changed'};}
    stage(adapters,'challenge_verified','challenge_signature_and_binding_verified','watch_authorization');
    const nonceKey=`${challenge.payloadBase64}:${challenge.signatureBase64}`;if(consumed.has(nonceKey))return{accepted:false,stage:'replay',reason:'challenge-already-consumed'};consumed.add(nonceKey);if(consumed.size>512){const oldest=consumed.values().next().value as string|undefined;if(oldest)consumed.delete(oldest);}
    const phoneProof=await api.deviceCacheCreateWatchV3Proof!({memberId:input.memberId,roundId:input.roundId,roundRevision:input.roundRevision,courseId:input.courseId,teeId:input.teeId,holesSnapshotSHA256:nativeDigest.holesSnapshotSHA256,signedChallenge:challenge});
    if(!current()){stage(adapters,'client_flow_failed','identity_or_round_changed');return{accepted:false,stage:'phone-proof',reason:'identity-or-round-changed'};}
    stage(adapters,'phone_proof_created','secure_enclave_proof_created','watch_authorization');
    stage(adapters,'authorization_call_started','authorization_native_call','watch_authorization');
    const result=await api.deviceCacheAuthorizeWatchV3!({memberId:input.memberId,roundId:input.roundId,roundRevision:input.roundRevision,accessToken:input.accessToken,signedChallenge:challenge,phoneProof});
    stage(adapters,'authorization_call_returned','authorization_native_call_returned','watch_authorization');
    if(!current()||!inspectDirectCacheV3Authorization(result.signedAuthorization,result.context)){stage(adapters,'client_flow_failed','authorization_context_invalid','watch_authorization');return{accepted:false,stage:'authorization-validation',reason:'signed-v3-authorization-context-invalid'};}
    if(!(await api.deviceCacheVerifyWatchV3Authorization!({memberId:input.memberId,roundId:input.roundId,roundRevision:input.roundRevision,courseId:input.courseId,teeId:input.teeId,holesSnapshotSHA256:input.holesSnapshotSHA256,signedAuthorization:result.signedAuthorization,context:result.context}))){stage(adapters,'client_flow_failed','authorization_signature_or_cache_binding_invalid','watch_authorization');return{accepted:false,stage:'authorization-signature',reason:'issuer-signature-or-cache-binding-invalid'};}
    if(!current())return currentFailure();
    stage(adapters,'authorization_verified','authorization_signature_and_binding_verified','watch_authorization');
    return{prepared:Object.freeze({memberId:input.memberId,roundId:input.roundId,roundRevision:input.roundRevision,courseId:input.courseId,teeId:input.teeId,holesSnapshotSHA256:nativeDigest.holesSnapshotSHA256,sequence:result.context.sequence,expiresAt:result.context.expiresAt,signedAuthorization:result.signedAuthorization,phoneProof,context:result.context})};
  }catch(error){stage(adapters,'client_flow_failed',safeDiagnosticCode(error),'watch_authorization');return mappedFailure(error,'challenge-proof-authorization');}
}
/** Reuses the exact signed authorization/proof on retries; native code rereads the
 * authorized encrypted cache and the Watch must ACK the matching sequence and digest. */
export async function sendPreparedDirectCacheWatchV3(input:DirectCacheV3Input,prepared:PreparedDirectCacheV3,adapters:Adapters={}):Promise<DirectCacheV3Result>{
  const ready=directCacheReady(input,adapters);if('accepted'in ready)return ready;
  const {api,current}=ready;
  if(prepared.memberId!==input.memberId||prepared.roundId!==input.roundId||prepared.roundRevision!==input.roundRevision||prepared.courseId!==input.courseId||prepared.teeId!==input.teeId||prepared.holesSnapshotSHA256!==input.holesSnapshotSHA256||prepared.expiresAt<=Date.now())return{accepted:false,stage:'authorization-expired-or-mismatched',reason:prepared.expiresAt<=Date.now()?'source-authorization-expired':'round-selection-mismatch'};
  try{
    stage(adapters,'watch_send_call_started','watch_send_native_call','watch_authorization');
    if(!current()||!(await api.deviceCacheVerifyWatchV3Authorization!({memberId:input.memberId,roundId:input.roundId,roundRevision:input.roundRevision,courseId:input.courseId,teeId:input.teeId,holesSnapshotSHA256:input.holesSnapshotSHA256,signedAuthorization:prepared.signedAuthorization,context:prepared.context})))return{accepted:false,stage:'authorization-signature',reason:'issuer-signature-or-cache-binding-invalid'};
    if(!current())return{accepted:false,stage:'delivery',reason:'selection-changed-before-direct-send'};
    const delivered=await api.deviceCacheSendAuthorizedWatchV3!({memberId:input.memberId,roundId:input.roundId,courseId:input.courseId,teeId:input.teeId,holesSnapshotSHA256:prepared.holesSnapshotSHA256,signedAuthorization:prepared.signedAuthorization,phoneProof:prepared.phoneProof,context:prepared.context});
    stage(adapters,'watch_send_call_returned',delivered.accepted?'watch_acknowledged':safeDiagnosticCode(delivered.reason),'watch_authorization');
    if(prepared.expiresAt<=Date.now()||delivered.sequence!==prepared.sequence||delivered.holesSnapshotSHA256!==prepared.holesSnapshotSHA256||delivered.courseId!==prepared.courseId||delivered.teeId!==prepared.teeId||typeof delivered.authorizationId!=='string'||!HASH.test(delivered.authorizationId)||!Number.isSafeInteger(delivered.receivedAt)||(delivered.receivedAt??0)>prepared.expiresAt||!['accepted','alreadyAccepted'].includes(delivered.result??''))return{accepted:false,stage:'direct-watch-delivery',reason:delivered.reason??(prepared.expiresAt<=Date.now()?'source-authorization-expired':'watch-acknowledgement-invalid')};
    return{accepted:true,stage:'direct-watch-delivery',holes:18};
  }catch(error){stage(adapters,'client_flow_failed',safeDiagnosticCode(error),'watch_authorization');return mappedFailure(error,'direct-watch-delivery');}
}
function safeDiagnosticCode(value:unknown):string{const raw=value&&typeof value==='object'&&'code'in value?String((value as {code?:unknown}).code??''):'unknown';return /^[A-Z0-9_-]{1,64}$/.test(raw)?raw.toLowerCase().replace(/_/g,'-'):'native-or-network-error';}
/** Compatibility one-shot wrapper; the automatic member coordinator uses the
 * prepare/send split so it can authorize ahead of reachability and retry safely. */
export async function runDirectCacheWatchV3(input:DirectCacheV3Input,adapters:Adapters):Promise<DirectCacheV3Result>{
  const prepared=await prepareDirectCacheWatchV3(input,adapters);if(!('prepared'in prepared))return prepared;
  return sendPreparedDirectCacheWatchV3(input,prepared.prepared,adapters);
}
export function clearDirectCacheV3ReplayTestState():void{consumed.clear();}
