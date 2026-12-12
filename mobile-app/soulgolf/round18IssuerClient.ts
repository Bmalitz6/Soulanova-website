import {AppState, NativeModules, Platform} from 'react-native';
import {ownerFieldTestEnabled} from './ownerFieldTest';
import type {SignedScorecardPermission, LicensedRound18Context} from './licensedWatchScorecardV2';
import {sendLicensedRound18Permission} from './licensedWatchScorecardV2';

export type Round18Challenge = Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;
export type Round18Proof = Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;
type SourceRequest = Readonly<{publicId:'2XS4FGGP';installationScope:string;signedPermission:unknown;signedAcquisition:unknown;signedAccess:unknown;holesSnapshotSHA256:string}>;
type NativeClient = {
  /** Native implementation must read the authenticated encrypted cache and make the mTLS request. */
  deviceCacheRound18Challenge?:(input:SourceRequest & {accessToken:string})=>Promise<Round18Challenge>;
  /** Verifies the pinned issuer signature and creates the canonical proof from cache facts + Secure Enclave. */
  deviceCacheCreateRound18Proof?:(input:{memberId:string;publicId:'2XS4FGGP';roundId:string;roundRevision:number;signedChallenge:Round18Challenge})=>Promise<Round18Proof>;
  /** Performs the second mTLS request and returns the exact signed issuer envelope. */
  deviceCacheAuthorizeRound18?:(input:SourceRequest & {accessToken:string;signedChallenge:Round18Challenge;phoneProof:Round18Proof})=>Promise<{signedPermission:SignedScorecardPermission;context:LicensedRound18Context}>;
  /** Re-verifies the exact permission envelope with the pinned authority before any Watch send. */
  deviceCacheVerifyRound18Permission?:(input:{signedPermission:SignedScorecardPermission;context:LicensedRound18Context;memberId:string;roundId:string;roundRevision:number;courseId:string;teeId:string;holesSnapshotSHA256:string})=>Promise<boolean>;
};
export type Round18IssuerClientInput = Readonly<{
  memberId:string; accessToken:string; installationScope:string; roundId:string; roundRevision:number; courseId:string; teeId:string;
  publicId:'2XS4FGGP'; source:Omit<SourceRequest,'holesSnapshotSHA256'>; holesSnapshotSHA256:string;
  currentMember:()=>string|null; currentRound:()=>string|null; currentSelection:()=>boolean;
}>;
export type Round18IssuerClientResult = Readonly<{accepted:boolean;stage:string;reason?:string}>;

const SHA=/^[a-f0-9]{64}$/;
const BASE64=/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).sort().join(',')===[...keys].sort().join(',');
const envelope=(v:unknown):v is {algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}=>isRecord(v)&&exact(v,['algorithm','payloadBase64','signatureBase64'])&&v.algorithm==='ECDSA-SHA256'&&typeof v.payloadBase64==='string'&&v.payloadBase64.length>0&&v.payloadBase64.length<=32768&&BASE64.test(v.payloadBase64)&&typeof v.signatureBase64==='string'&&v.signatureBase64.length>0&&v.signatureBase64.length<=512&&BASE64.test(v.signatureBase64);
const native=()=>NativeModules.SoulGolfTransientModule as NativeClient|undefined;
const consumedChallenges=new Set<string>();

function inspectChallenge(value:unknown,input:Round18IssuerClientInput,now:number):Record<string,unknown>|null{
  if(!envelope(value))return null;
  try{
    const bytes=atob(value.payloadBase64);if(!bytes||bytes.length>16384)return null;
    const utf8=Array.from(bytes,c=>`%${c.charCodeAt(0).toString(16).padStart(2,'0')}`).join('');
    const p=JSON.parse(decodeURIComponent(utf8));
    const keys=['schemaVersion','challengeId','nonceBase64','memberScope','phoneInstallationScope','phoneCertificateSHA256','watchInstallationScope','pairingBindingSHA256','pairGeneration','pairRevision','roundId','roundRevision','sequence','pairValidUntil','roundValidUntil','entitlementRevision','providerUpdateRevision','entitlementAccessUntil','attributionEnvelopeSHA256','attributionSourceEvidenceSHA256','publicId','courseId','teeId','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256','sourceFetchedAt','sourceExpiresAt','sourceAccessValidUntil','holesSnapshotSHA256','attributionSHA256','issuedAt','expiresAt'];
    if(!isRecord(p)||!exact(p,keys)||p.schemaVersion!=='soulgolf.device-local-scorecard-round18-proof-challenge.v1'||typeof p.challengeId!=='string'||!/^[A-Za-z0-9_-]{16,120}$/.test(p.challengeId)||typeof p.nonceBase64!=='string'||!BASE64.test(p.nonceBase64))return null;
    const nonce=atob(p.nonceBase64);if(nonce.length!==32||btoa(nonce)!==p.nonceBase64)return null;
    const timeKeys=['pairValidUntil','roundValidUntil','entitlementAccessUntil','sourceFetchedAt','sourceExpiresAt','sourceAccessValidUntil','issuedAt','expiresAt'];
    if(!timeKeys.every(k=>Number.isSafeInteger(p[k]))||!['pairGeneration','pairRevision','sequence','entitlementRevision'].every(k=>Number.isSafeInteger(p[k])&&(p[k] as number)>0)||!Number.isSafeInteger(p.roundRevision)||!Number.isSafeInteger(p.providerUpdateRevision)||
      (p.issuedAt as number)>now+3000||now<(p.issuedAt as number)||(p.expiresAt as number)<=now||(p.expiresAt as number)-(p.issuedAt as number)>60000||
      !['phoneCertificateSHA256','pairingBindingSHA256','attributionEnvelopeSHA256','attributionSourceEvidenceSHA256','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256','holesSnapshotSHA256','attributionSHA256'].every(k=>typeof p[k]==='string'&&SHA.test(p[k] as string))||
      p.attributionEnvelopeSHA256!==p.sourcePermissionSHA256||p.memberScope!==input.memberId||p.phoneInstallationScope!==input.installationScope||p.roundId!==input.roundId||p.roundRevision!==input.roundRevision||p.publicId!==input.publicId||p.courseId!==input.courseId||p.teeId!==input.teeId||p.holesSnapshotSHA256!==input.holesSnapshotSHA256||
      [p.pairValidUntil,p.roundValidUntil,p.entitlementAccessUntil,p.sourceExpiresAt,p.sourceAccessValidUntil].some(v=>(v as number)<=now))return null;
    const digestKey=`${p.challengeId}:${p.nonceBase64}:${value.payloadBase64}`;
    if(consumedChallenges.has(digestKey))return null;
    Object.defineProperty(p,'__localReplayKey',{value:digestKey,enumerable:false});
    return p;
  }catch{return null;}
}

/**
 * Round-18 issuer orchestration. Signature verification/proof signing and both mTLS
 * requests stay native; JavaScript checks current selection and the exact V2 envelope
 * shape, then hands the verified server permission to the existing default-off sender.
 */
type Round18Adapters={nativeClient?:NativeClient;verifyChallenge:(challenge:Round18Challenge)=>Promise<boolean>;send?:(value:{signedPermission:SignedScorecardPermission;context:LicensedRound18Context;currentMember:()=>string|null;currentRound:()=>string|null;currentSelection:()=>boolean})=>Promise<{accepted:boolean;reason?:string}>};

/** Protocol core is exported for synthetic contract tests. It cannot bypass the
 * independent default-off sender gate or native source/signature verification. */
export async function runRound18IssuerProtocol(input:Round18IssuerClientInput,adapters:Round18Adapters):Promise<Round18IssuerClientResult>{
  const current=()=>input.currentMember()===input.memberId&&input.currentRound()===input.roundId&&input.currentSelection();
  if(consumedChallenges.size>=512)return{accepted:false,stage:'challenge-replay',reason:'local-challenge-replay-window-full'};
  if(!input.memberId||!input.accessToken||!input.roundId||!Number.isSafeInteger(input.roundRevision)||input.roundRevision<0||!SHA.test(input.holesSnapshotSHA256)||!current())return{accepted:false,stage:'active-round',reason:'stale-member-or-round'};
  const api=adapters.nativeClient??native();
  if(!api?.deviceCacheRound18Challenge||!api.deviceCacheCreateRound18Proof||!api.deviceCacheAuthorizeRound18||!api.deviceCacheVerifyRound18Permission)return{accepted:false,stage:'native-issuer-bridge',reason:'round18-native-mtls-client-unavailable'};
  const source:SourceRequest={...input.source,publicId:input.publicId,installationScope:input.installationScope,holesSnapshotSHA256:input.holesSnapshotSHA256};
  if(!envelope(source.signedPermission)||!envelope(source.signedAcquisition)||!envelope(source.signedAccess))return{accepted:false,stage:'source-validation',reason:'signed-cache-source-invalid'};
  try{
    const challenge=await api.deviceCacheRound18Challenge({...source,accessToken:input.accessToken});
    if(!current()||AppState.currentState!=='active')return{accepted:false,stage:'challenge',reason:'identity-or-round-changed'};
    const payload=inspectChallenge(challenge,input,Date.now());
    if(!payload||!(await adapters.verifyChallenge(challenge)))return{accepted:false,stage:'challenge-verification',reason:'signed-challenge-invalid-or-stale'};
    const replayKey=(payload as Record<string,unknown>).__localReplayKey as string;
    // Reserve locally before any await that can sign or authorize. The server also
    // consumes its monotonic sequence; this prevents an in-process duplicate attempt.
    consumedChallenges.add(replayKey);
    const proof=await api.deviceCacheCreateRound18Proof({memberId:input.memberId,publicId:input.publicId,roundId:input.roundId,roundRevision:input.roundRevision,signedChallenge:challenge});
    if(!envelope(proof)||!current()||Date.now()>=(payload.expiresAt as number))return{accepted:false,stage:'phone-proof',reason:'proof-invalid-or-challenge-expired'};
    const response=await api.deviceCacheAuthorizeRound18({...source,accessToken:input.accessToken,signedChallenge:challenge,phoneProof:proof});
    if(!response||!envelope(response.signedPermission)||!current())return{accepted:false,stage:'issuer-response',reason:'signed-permission-invalid-or-round-changed'};
    const permissionVerified=await api.deviceCacheVerifyRound18Permission({signedPermission:response.signedPermission,context:response.context,memberId:input.memberId,roundId:input.roundId,roundRevision:input.roundRevision,courseId:input.courseId,teeId:input.teeId,holesSnapshotSHA256:input.holesSnapshotSHA256});
    if(!permissionVerified||!current()||AppState.currentState!=='active')return{accepted:false,stage:'issuer-response-verification',reason:'signed-permission-signature-or-context-invalid'};
    // Native adapter verifies the issuer signature and full payload/context before this call.
    const send=adapters.send??sendLicensedRound18Permission;
    const sent=await send({signedPermission:response.signedPermission,context:response.context,currentMember:input.currentMember,currentRound:input.currentRound,currentSelection:input.currentSelection});
    return sent.accepted?{accepted:true,stage:'watch-delivery'}:{accepted:false,stage:'watch-delivery',reason:sent.reason??'watch-rejected'};
  }catch{return{accepted:false,stage:'round18-authorization',reason:'challenge-proof-or-issuer-authorization-failed'};}
}

export async function issueAndSendRound18(input:Round18IssuerClientInput,adapters:Round18Adapters):Promise<Round18IssuerClientResult>{
  if(!ownerFieldTestEnabled||process.env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED!=='true'||Platform.OS!=='ios'||AppState.currentState!=='active')return{accepted:false,stage:'feature-gate',reason:'licensed-watch-v2-disabled'};
  return runRound18IssuerProtocol(input,adapters);
}

/** Test hook only; callers cannot enable real transfer through this function. */
export function clearRound18ChallengeReplayTestState():void{consumedChallenges.clear();}
