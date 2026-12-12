import {AppState, NativeModules, Platform} from 'react-native';
import {ownerFieldTestEnabled} from './ownerFieldTest';

export const WATCH_PAIRING_CHALLENGE_V1 = 'soulgolf.watch-pair-enrollment.challenge.v1' as const;
export const WATCH_PAIRING_REPLACEMENT_CHALLENGE_V1 = 'soulgolf.watch-pair-replacement.challenge.v1' as const;
export const WATCH_PAIRING_ATTESTATION_V1 = 'soulgolf.watch-pair-enrollment-attestation.v1' as const;
export type SignedWatchPairingChallenge = Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;
export type SignedWatchPairingAttestation = Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;

type PairProof = Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;
export type PairingRecipient = Readonly<{
  ready:true; watchInstallationScope:string; pairingBindingSHA256:string;
  watchPublicKeyX963Base64:string; watchPublicKeyX963SHA256:string; watchProofSHA256:string; watchProof:PairProof;
  proofVerifiedAt:number; receiverNativeIntegrationCommit:string; status?:PairingReadiness; proofState?:string; proofMessageOutcome?:string;
}>;
export type PairingReadiness = Readonly<{supported?:boolean;activationState?:string;activated?:boolean;paired?:boolean;appInstalled?:boolean;reachable?:boolean}>;
type PairingRecipientUnavailable = Readonly<{ready:false;reason?:string;status?:PairingReadiness;proofState?:string;proofMessageOutcome?:string}>;
type NativeBridge={
  readScorecardV2Recipient?:()=>Promise<PairingRecipient|PairingRecipientUnavailable>;
  deviceCacheCreateWatchPairingAttestation?:(config:{developmentProjectRef:'rhkaerduobytsmezllpe';memberId:string;signedChallenge:SignedWatchPairingChallenge})=>Promise<NativeAttestationResult>;
  deviceCacheReadWatchPairingIdentity?:(config:{developmentProjectRef:'rhkaerduobytsmezllpe';memberId:string})=>Promise<{schemaVersion:string;memberScope:string;phoneInstallationScope:string;phoneCertificateSHA256:string}>;
};
type NativeAttestationResult=Readonly<{status:'signed';algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}|{status:'diagnostic';stage:string;code:string}>;
export type WatchPairingAuthClient={auth:{getSession:()=>Promise<{data:{session:{access_token:string;user:{id:string;is_anonymous?:boolean}}|null};error?:unknown}>;getUser:()=>Promise<{data:{user:{id:string;is_anonymous?:boolean}|null};error?:unknown}>}};
export type WatchPairingRunResult=Readonly<{ok:boolean;status:'enrolled'|'rebound'|'already-enrolled'|'account-changed'|'unavailable'|'rejected';generation?:number;expiresAt?:string;reason?:string;stage?:string;readiness?:PairingReadiness;proofState?:string;proofMessageOutcome?:string}>;
type PairRecord=Record<string,unknown>;
type FetchLike=(input:string|URL,init?:RequestInit)=>Promise<Response>;
const DEVELOPMENT_FUNCTIONS_ORIGIN='https://rhkaerduobytsmezllpe.supabase.co/functions/v1';
const native=()=>NativeModules.SoulWalkWatchConnectivityModule as NativeBridge|undefined;
const transient=()=>NativeModules.SoulGolfTransientModule as NativeBridge|undefined;
const id=(v:unknown)=>typeof v==='string'&&/^[-A-Za-z0-9_:]{1,150}$/.test(v);
const sha=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const base64=(v:unknown,max:number)=>typeof v==='string'&&v.length>0&&v.length<=max&&/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(v);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).sort().join(',')===[...keys].sort().join(',');
const decode=(value:unknown,max=8192):Record<string,unknown>|null=>{
 if(!record(value)||!exact(value,['algorithm','payloadBase64','signatureBase64'])||value.algorithm!=='ECDSA-SHA256'||!base64(value.payloadBase64,max)||!base64(value.signatureBase64,512))return null;
 try{const raw=atob(value.payloadBase64 as string);if(!raw||raw.length>max)return null;const utf8=Array.from(raw,c=>`%${c.charCodeAt(0).toString(16).padStart(2,'0')}`).join('');const parsed=JSON.parse(decodeURIComponent(utf8));return record(parsed)?parsed:null;}catch{return null;}
};
const ATTESTATION_DIAGNOSTICS:Readonly<Record<string,string>>=Object.freeze({
 'development-challenge-signature-invalid':'development-challenge-signature',
 'development-signer-pin-missing-or-untrusted':'development-signer-pin',
 'challenge-payload-nonce-identity-or-expiry-mismatch':'challenge-validation',
 'secure-enclave-key-or-certificate-lookup-failed':'secure-enclave-identity-lookup',
 'secure-enclave-signing-failed':'secure-enclave-signing',
 'phone-attestation-serialization-or-format-failed':'phone-attestation-format',
 'native-attestation-context-unavailable':'native-context',
 'native-attestation-execution-failed':'native-execution',
});
/** Accepts only fixed diagnostic codes/stages; all native error text and extra fields are discarded. */
export function sanitizeNativeAttestationDiagnostic(value:unknown):Readonly<{stage:string;code:string}>|null{
 if(!record(value)||value.status!=='diagnostic'||typeof value.code!=='string')return null;
 const expectedStage=ATTESTATION_DIAGNOSTICS[value.code];
 if(!expectedStage||value.stage!==expectedStage)return null;
 return{stage:expectedStage,code:value.code};
}

export function inspectPairingChallenge(envelope:SignedWatchPairingChallenge,context:{memberId:string;recipient:PairingRecipient;now?:number}):Record<string,unknown>|null{
 const p=decode(envelope);const now=context.now??Date.now();
 const keys=['schemaVersion','challengeId','nonceBase64','memberScope','phoneInstallationScope','phoneCertificateSHA256','watchInstallationScope','watchPublicKeyX963SHA256','pairingBindingSHA256','watchProofSHA256','issuedAt','expiresAt'];
 let nonceBytes=0;try{if(p&&base64(p.nonceBase64,128))nonceBytes=atob(p.nonceBase64 as string).length;}catch{}
 if(!p||!exact(p,keys)||p.schemaVersion!==WATCH_PAIRING_CHALLENGE_V1||!id(p.challengeId)||!base64(p.nonceBase64,128)||nonceBytes!==32||
   !id(p.memberScope)||!id(p.phoneInstallationScope)||!sha(p.phoneCertificateSHA256)||!sha(p.watchPublicKeyX963SHA256)||
   !sha(p.pairingBindingSHA256)||p.watchProofSHA256!==context.recipient.watchProofSHA256||!Number.isSafeInteger(p.issuedAt)||!Number.isSafeInteger(p.expiresAt)||
   (p.issuedAt as number)>now||(p.expiresAt as number)<=now||(p.expiresAt as number)-(p.issuedAt as number)>60_000||
   p.memberScope!==context.memberId||p.watchInstallationScope!==context.recipient.watchInstallationScope||
   p.watchPublicKeyX963SHA256!==context.recipient.watchPublicKeyX963SHA256||p.pairingBindingSHA256!==context.recipient.pairingBindingSHA256)return null;
 return p;
}

export type PairingReplacementSource=Readonly<{phoneInstallationScope:string;generation:number;revision:number;pairingBindingSHA256:string}>;
export function isPairingReplacementSource(value:unknown,memberId:string,recipient:PairingRecipient,now=Date.now()):value is PairRecord{
 return record(value)&&value.memberId===memberId&&value.source==='server_verified_pair_record'&&value.revoked===false&&
  id(value.phoneInstallationScope)&&value.phoneInstallationScope!==''&&sha(value.phoneCertificateSHA256)&&
  value.watchInstallationScope===recipient.watchInstallationScope&&value.watchPublicKeyX963SHA256===recipient.watchPublicKeyX963SHA256&&
  sha(value.pairingBindingSHA256)&&typeof value.receiverNativeIntegrationCommit==='string'&&/^[a-f0-9]{40}$/.test(value.receiverNativeIntegrationCommit)&&Number.isSafeInteger(value.generation)&&Number(value.generation)>0&&
  Number.isSafeInteger(value.revision)&&Number(value.revision)>0&&typeof value.expiresAt==='string'&&Number.isFinite(Date.parse(value.expiresAt))&&Date.parse(value.expiresAt)>now;
}

export function inspectPairingReplacementChallenge(envelope:SignedWatchPairingChallenge,context:{memberId:string;recipient:PairingRecipient;phoneInstallationScope:string;phoneCertificateSHA256:string;replacementOf?:PairingReplacementSource;now?:number}):Record<string,unknown>|null{
 const p=decode(envelope);const now=context.now??Date.now();const replacement=context.replacementOf?{phoneInstallationScope:context.replacementOf.phoneInstallationScope,
  generation:context.replacementOf.generation,revision:context.replacementOf.revision,pairingBindingSHA256:context.replacementOf.pairingBindingSHA256}:undefined;
 const keys=['schemaVersion','challengeId','nonceBase64','memberScope','phoneInstallationScope','phoneCertificateSHA256','watchInstallationScope','watchPublicKeyX963SHA256','pairingBindingSHA256','watchProofSHA256','receiverNativeIntegrationCommit','replacementOf','issuedAt','expiresAt'];
 let nonceBytes=0;try{if(p&&base64(p.nonceBase64,128))nonceBytes=atob(p.nonceBase64 as string).length;}catch{}
 if(!p||!exact(p,keys)||p.schemaVersion!==WATCH_PAIRING_REPLACEMENT_CHALLENGE_V1||!id(p.challengeId)||!base64(p.nonceBase64,128)||nonceBytes!==32||
  p.memberScope!==context.memberId||p.phoneInstallationScope!==context.phoneInstallationScope||p.phoneCertificateSHA256!==context.phoneCertificateSHA256||
  p.watchInstallationScope!==context.recipient.watchInstallationScope||p.watchPublicKeyX963SHA256!==context.recipient.watchPublicKeyX963SHA256||
  p.pairingBindingSHA256!==context.recipient.pairingBindingSHA256||p.watchProofSHA256!==context.recipient.watchProofSHA256||
  p.receiverNativeIntegrationCommit!==context.recipient.receiverNativeIntegrationCommit||!record(p.replacementOf)||!exact(p.replacementOf,['phoneInstallationScope','generation','revision','pairingBindingSHA256'])||
  !id(p.replacementOf.phoneInstallationScope)||p.replacementOf.phoneInstallationScope===context.phoneInstallationScope||
  !Number.isSafeInteger(p.replacementOf.generation)||Number(p.replacementOf.generation)<1||!Number.isSafeInteger(p.replacementOf.revision)||Number(p.replacementOf.revision)<1||
  !sha(p.replacementOf.pairingBindingSHA256)||(context.replacementOf&&JSON.stringify(p.replacementOf)!==JSON.stringify(replacement))||
  !Number.isSafeInteger(p.issuedAt)||!Number.isSafeInteger(p.expiresAt)||
  (p.issuedAt as number)>now||(p.expiresAt as number)<=now||(p.expiresAt as number)-(p.issuedAt as number)>60_000)return null;
 return p;
}

export function inspectPairingAttestation(envelope:SignedWatchPairingAttestation,challenge:Record<string,unknown>,context:{memberId:string;recipient:PairingRecipient;now?:number}):Record<string,unknown>|null{
 const p=decode(envelope,16384);const now=context.now??Date.now();
 const keys=['schemaVersion','challengeId','nonceSHA256','memberScope','phoneInstallationScope','phoneCertificateSHA256','watchInstallationScope','watchPublicKeyX963Base64','watchPublicKeyX963SHA256','pairingBindingSHA256','watchProof','wcSessionObservation','observedAt','expiresAt','serverPersistence','licensedCourseFactsIncluded'];
 if(!p||!exact(p,keys)||p.schemaVersion!==WATCH_PAIRING_ATTESTATION_V1||p.challengeId!==challenge.challengeId||
   !sha(p.nonceSHA256)||p.memberScope!==context.memberId||p.phoneInstallationScope!==challenge.phoneInstallationScope||
   p.phoneCertificateSHA256!==challenge.phoneCertificateSHA256||p.watchInstallationScope!==context.recipient.watchInstallationScope||
   p.watchPublicKeyX963SHA256!==context.recipient.watchPublicKeyX963SHA256||p.pairingBindingSHA256!==context.recipient.pairingBindingSHA256||
   p.wcSessionObservation!=='activated-paired-installed-reachable'||p.serverPersistence!==false||p.licensedCourseFactsIncluded!==false||
   !Number.isSafeInteger(p.observedAt)||!Number.isSafeInteger(p.expiresAt)||(p.observedAt as number)>now||
   (p.expiresAt as number)!==(challenge.expiresAt as number)||(p.expiresAt as number)<=now||
   !record(p.watchProof)||p.watchProof.algorithm!=='ECDSA-SHA256'||!base64(p.watchProof.payloadBase64,8192)||!base64(p.watchProof.signatureBase64,512))return null;
 return p;
}

/** The native module reports safe state and verifies the Watch signature. */
export async function readVerifiedPairingRecipientState():Promise<PairingRecipient|PairingRecipientUnavailable>{
 if(Platform.OS!=='ios')return{ready:false,reason:'ios-only'};
 const bridge=native();if(typeof bridge?.readScorecardV2Recipient!=='function')return{ready:false,reason:'native-pairing-bridge-missing'};
 try{
  const value=await bridge.readScorecardV2Recipient();
  if(!value||value.ready!==true)return value??{ready:false,reason:'native-pairing-readiness-empty'};
  if(!id(value.watchInstallationScope)||!sha(value.pairingBindingSHA256)||
    !base64(value.watchPublicKeyX963Base64,256)||!sha(value.watchPublicKeyX963SHA256)||!sha(value.watchProofSHA256)||
    !value.watchProof||value.watchProof.algorithm!=='ECDSA-SHA256'||!base64(value.watchProof.payloadBase64,8192)||
    !base64(value.watchProof.signatureBase64,512)||!Number.isSafeInteger(value.proofVerifiedAt)||
    !/^[a-f0-9]{40}$/.test(value.receiverNativeIntegrationCommit))return{ready:false,reason:'watch-signed-proof-invalid',status:value.status,proofState:value.proofState};
  return value;
 }catch{return{ready:false,reason:'native-pairing-readiness-error'};}
}
export async function readVerifiedPairingRecipient():Promise<PairingRecipient|null>{
 const value=await readVerifiedPairingRecipientState();return value.ready?value:null;
}

/** Give the foreground Watch's existing signed announcement a short bounded
 * window to arrive after the transport ping; never contacts the server here. */
export async function waitForWatchProof(timeoutMs=4000,intervalMs=200):Promise<PairingRecipient|PairingRecipientUnavailable>{
 const deadline=Date.now()+timeoutMs;let latest:PairingRecipient|PairingRecipientUnavailable={ready:false,reason:'watch-pairing-not-ready'};
 do{
  latest=await readVerifiedPairingRecipientState();
  if(latest.ready)return latest;
  // Reachability is asynchronous and can lag Watch foreground/activation
  // transitions. Keep polling this bounded window instead of treating an
  // earlier false snapshot as final. No network or authorization call occurs
  // while waiting.
  if(AppState.currentState!=='active')return{ready:false,reason:'iphone-app-not-active',status:latest.status,proofState:latest.proofState,proofMessageOutcome:latest.proofMessageOutcome};
  if(Date.now()>=deadline)break;
  await new Promise(resolve=>setTimeout(resolve,intervalMs));
 }while(Date.now()<=deadline);
 return latest;
}

/**
 * Creates an owner-field Development request for Session 4/5's atomic
 * create-only pairing endpoint. The phone signer checks the active verified
 * member, enrolled Secure Enclave identity, current Watch proof, and signed
 * one-use server challenge before emitting the attestation. This function does
 * not call the issuer or activate licensed delivery.
 */
export async function createWatchPairEnrollment(input:{memberId:string;signedChallenge:SignedWatchPairingChallenge;isCurrent:()=>boolean;identity?:{phoneInstallationScope:string;phoneCertificateSHA256:string};replacementOf?:PairingReplacementSource}):Promise<{ok:true;challenge:SignedWatchPairingChallenge;phoneAttestation:SignedWatchPairingAttestation;recipient:PairingRecipient}|{ok:false;stage:string;code:string}>{
 const fail=(stage:string,code:string)=>({ok:false as const,stage,code});
 if(!ownerFieldTestEnabled||Platform.OS!=='ios')return fail('owner-field-gate','native-attestation-context-unavailable');
 if(AppState.currentState!=='active'||!id(input.memberId)||!input.isCurrent())return fail('native-context','native-attestation-context-unavailable');
 const recipient=await readVerifiedPairingRecipient();if(!recipient||!input.isCurrent())return fail('watch-proof','challenge-payload-nonce-identity-or-expiry-mismatch');
 const payload=decode(input.signedChallenge);
 const challenge=payload?.schemaVersion===WATCH_PAIRING_REPLACEMENT_CHALLENGE_V1&&input.identity&&input.replacementOf
  ?inspectPairingReplacementChallenge(input.signedChallenge,{memberId:input.memberId,recipient,...input.identity,replacementOf:input.replacementOf})
  :inspectPairingChallenge(input.signedChallenge,{memberId:input.memberId,recipient});
 if(!challenge)return fail('challenge-validation','challenge-payload-nonce-identity-or-expiry-mismatch');
 const signer=transient();if(typeof signer?.deviceCacheCreateWatchPairingAttestation!=='function')return fail('native-context','native-attestation-context-unavailable');
 try{
  const nativeResult=await signer.deviceCacheCreateWatchPairingAttestation({developmentProjectRef:'rhkaerduobytsmezllpe',memberId:input.memberId,signedChallenge:input.signedChallenge});
  const nativeDiagnostic=sanitizeNativeAttestationDiagnostic(nativeResult);
  if(nativeDiagnostic)return{ok:false,...nativeDiagnostic};
  if(!record(nativeResult)||nativeResult.status!=='signed'||nativeResult.algorithm!=='ECDSA-SHA256'||
    !base64(nativeResult.payloadBase64,32768)||!base64(nativeResult.signatureBase64,512))return fail('phone-attestation-format','phone-attestation-serialization-or-format-failed');
  const phoneAttestation:SignedWatchPairingAttestation={algorithm:nativeResult.algorithm,payloadBase64:nativeResult.payloadBase64,signatureBase64:nativeResult.signatureBase64};
  if(AppState.currentState!=='active'||!input.isCurrent())return fail('challenge-validation','challenge-payload-nonce-identity-or-expiry-mismatch');
  if(!inspectPairingAttestation(phoneAttestation,challenge,{memberId:input.memberId,recipient}))return fail('phone-attestation-format','phone-attestation-serialization-or-format-failed');
  const current=await readVerifiedPairingRecipient();
  if(!current||current.watchInstallationScope!==recipient.watchInstallationScope||current.pairingBindingSHA256!==recipient.pairingBindingSHA256)return fail('challenge-validation','challenge-payload-nonce-identity-or-expiry-mismatch');
  return{ok:true,challenge:input.signedChallenge,phoneAttestation,recipient};
 }catch{return fail('native-execution','native-attestation-execution-failed');}
}

export function isServerVerifiedPairRecord(value:unknown,identity:{memberScope:string;phoneInstallationScope:string;phoneCertificateSHA256:string},recipient:PairingRecipient,now=Date.now(),lookupRecord=true):value is PairRecord{
 if(!record(value)||value.memberId!==identity.memberScope||value.phoneInstallationScope!==identity.phoneInstallationScope||
   value.watchInstallationScope!==recipient.watchInstallationScope||
   value.phoneCertificateSHA256!==identity.phoneCertificateSHA256||value.watchPublicKeyX963SHA256!==recipient.watchPublicKeyX963SHA256||
   typeof value.pairingBindingSHA256!=='string'||!sha(value.pairingBindingSHA256)||
   typeof value.receiverNativeIntegrationCommit!=='string'||!/^[a-f0-9]{40}$/.test(value.receiverNativeIntegrationCommit)||
   // The server binding digest includes the receiver integration commit, so it
   // changes on an app upgrade even when the enrolled Watch key/scope does not.
   // For an authenticated active-pair readback, stable member/phone/certificate/
   // Watch/key bindings establish identity; the server has independently
   // recomputed the stored versioned digest. Newly created enrollment responses
   // must still match this exact build's challenge and binding.
   (!lookupRecord&&(value.pairingBindingSHA256!==recipient.pairingBindingSHA256||
    value.receiverNativeIntegrationCommit!==recipient.receiverNativeIntegrationCommit))||
   (lookupRecord?(value.source!=='server_verified_pair_record'||value.revoked!==false):(value.revokedAt!==null))||
   !Number.isSafeInteger(value.generation)||Number(value.generation)<1||
   !Number.isSafeInteger(value.revision)||Number(value.revision)<1||typeof value.expiresAt!=='string'||!Number.isFinite(Date.parse(value.expiresAt))||Date.parse(value.expiresAt)<=now)return false;
 return true;
}

function isCommittedReplacement(value:unknown,identity:{memberScope:string;phoneInstallationScope:string;phoneCertificateSHA256:string},recipient:PairingRecipient,source:PairingReplacementSource,now:number):value is PairRecord{
 if(!record(value)||!exact(value,['schemaVersion','result','memberId','phoneInstallationScope','generation','watchInstallationScope','phoneCertificateSHA256',
  'watchPublicKeyX963SHA256','pairingBindingSHA256','receiverNativeIntegrationCommit','pairedAt','expiresAt','revision','replacedPair'])||
  value.schemaVersion!=='soulgolf.watch-pair-replacement-result.v1'||value.result!=='committed'||value.memberId!==identity.memberScope||
  value.phoneInstallationScope!==identity.phoneInstallationScope||value.watchInstallationScope!==recipient.watchInstallationScope||
  value.phoneCertificateSHA256!==identity.phoneCertificateSHA256||value.watchPublicKeyX963SHA256!==recipient.watchPublicKeyX963SHA256||
  value.pairingBindingSHA256!==recipient.pairingBindingSHA256||value.receiverNativeIntegrationCommit!==recipient.receiverNativeIntegrationCommit||
  !Number.isSafeInteger(value.generation)||Number(value.generation)<1||!Number.isSafeInteger(value.revision)||Number(value.revision)<1||
  typeof value.pairedAt!=='string'||!Number.isFinite(Date.parse(value.pairedAt))||Date.parse(value.pairedAt)>now||
  typeof value.expiresAt!=='string'||!Number.isFinite(Date.parse(value.expiresAt))||Date.parse(value.expiresAt)<=now||!record(value.replacedPair)||
  !exact(value.replacedPair,['phoneInstallationScope','generation','priorRevision','revokedRevision','pairingBindingSHA256'])||
  value.replacedPair.phoneInstallationScope!==source.phoneInstallationScope||value.replacedPair.generation!==source.generation||
  value.replacedPair.priorRevision!==source.revision||value.replacedPair.revokedRevision!==source.revision+1||
  value.replacedPair.pairingBindingSHA256!==source.pairingBindingSHA256)return false;
 return true;
}

/**
 * Performs only the Development paired-Watch enrollment handshake. It obtains
 * identity from authenticated Supabase + the native enrolled Secure Enclave
 * profile, verifies the server challenge through the native trust pin, enrolls
 * once, and confirms the server-owned pair through authenticated GET. It does
 * not request, send, or persist licensed course/round facts.
 */
export async function enrollDevelopmentPairedWatch(input:{client:WatchPairingAuthClient|null;currentMember:()=>string|null;fetcher?:FetchLike;now?:()=>number}):Promise<WatchPairingRunResult>{
 if(!ownerFieldTestEnabled)return{ok:false,status:'unavailable',stage:'owner-field-gate',reason:'owner-field-configuration-disabled'};
 if(Platform.OS!=='ios')return{ok:false,status:'unavailable',stage:'platform',reason:'ios-only'};
 if(AppState.currentState!=='active')return{ok:false,status:'unavailable',stage:'lifecycle',reason:'iphone-app-not-active'};
 if(!input.client)return{ok:false,status:'unavailable',stage:'authentication',reason:'auth-client-missing'};
 const fetcher=input.fetcher??fetch,now=input.now??Date.now;
 let token='',memberId='',stage='authentication';
 const stillCurrent=()=>!!memberId&&AppState.currentState==='active'&&input.currentMember()===memberId;
 try{
  const [sessionResult,userResult]=await Promise.all([input.client.auth.getSession(),input.client.auth.getUser()]);
  const session=sessionResult.data.session,user=userResult.data.user;
  if(sessionResult.error||userResult.error||!session||!user||session.user.is_anonymous||user.is_anonymous||
    !/^[-0-9a-f]{36}$/i.test(session.user.id)||session.user.id!==user.id||input.currentMember()!==user.id)return{ok:false,status:'account-changed'};
  memberId=user.id;token=session.access_token;
  if(!/^[A-Za-z0-9._~+/-]+=*$/.test(token)||token.length>8192)return{ok:false,status:'unavailable',stage:'authentication',reason:'access-token-invalid'};
  stage='development-configuration';
  const publishableKey=process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY??'';
  if(!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(publishableKey)||process.env.EXPO_PUBLIC_SUPABASE_URL!== 'https://rhkaerduobytsmezllpe.supabase.co'||process.env.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF!=='rhkaerduobytsmezllpe')return{ok:false,status:'unavailable',stage,reason:'development-project-configuration-invalid'};
  stage='phone-enrollment-identity';
  const transient=NativeModules.SoulGolfTransientModule as NativeBridge|undefined;
  if(typeof transient?.deviceCacheReadWatchPairingIdentity!=='function')return{ok:false,status:'unavailable',stage,reason:'native-phone-identity-bridge-missing'};
  let identity:Awaited<ReturnType<NonNullable<NativeBridge['deviceCacheReadWatchPairingIdentity']>>>;
  try{identity=await transient.deviceCacheReadWatchPairingIdentity({developmentProjectRef:'rhkaerduobytsmezllpe',memberId});}
  catch{return{ok:false,status:'unavailable',stage,reason:'enrolled-phone-identity-unavailable'};}
  if(!stillCurrent()||identity.schemaVersion!=='soulgolf.watch-phone-enrollment-identity.v1'||identity.memberScope!==memberId||
    !id(identity.phoneInstallationScope)||!sha(identity.phoneCertificateSHA256))return{ok:false,status:stillCurrent()?'unavailable':'account-changed',stage,reason:'enrolled-phone-identity-invalid'};
  stage='watch-connectivity-and-proof';
  const recipientState=await waitForWatchProof();
  if(!recipientState.ready)return{ok:false,status:'unavailable',stage,reason:recipientState.reason??'watch-pairing-not-ready',readiness:recipientState.status,proofState:recipientState.proofState,proofMessageOutcome:recipientState.proofMessageOutcome};
  const recipient=recipientState;
  if(!stillCurrent())return{ok:false,status:'account-changed'};
  const url=`${DEVELOPMENT_FUNCTIONS_ORIGIN}/soulgolf-watch-pairing`;
  const request=async(method:'GET'|'POST',body?:Record<string,unknown>)=>{
   if(!stillCurrent())throw Error('ACCOUNT_CHANGED');
   const response=await fetcher(url,{method,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),headers:{apikey:publishableKey,authorization:`Bearer ${token}`,accept:'application/json',...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   if(!stillCurrent())throw Error('ACCOUNT_CHANGED');
   let payload:unknown=null;try{payload=await response.json();}catch{}
   return{response,payload};
  };
  stage='server-active-pair-lookup';
  const lookup=await request('GET');
  if(!lookup.response.ok||!record(lookup.payload)||lookup.payload.schemaVersion!==1||!Array.isArray(lookup.payload.activePairings))return{ok:false,status:lookup.response.status===401||lookup.response.status===403?'rejected':'unavailable',stage,reason:`server-lookup-http-${lookup.response.status}-or-invalid-response`};
  if((lookup.payload.activePairings as unknown[]).some(row=>!record(row)||row.memberId!==memberId))return{ok:false,status:'rejected'};
  const rows=lookup.payload.activePairings as unknown[];
  const active=rows.filter(row=>isServerVerifiedPairRecord(row,identity,recipient,now()));
  if(active.length>1)return{ok:false,status:'rejected',stage:'server-active-pair-lookup',reason:'multiple-active-pairings-for-current-device'};
  if(active.length===1){const pair=active[0];return{ok:true,status:'already-enrolled',generation:Number(pair.generation),expiresAt:String(pair.expiresAt)};}
  const sourcePairs=rows.filter(row=>isPairingReplacementSource(row,memberId,recipient,now()));
  if(sourcePairs.length>1)return{ok:false,status:'rejected',stage:'server-active-pair-lookup',reason:'multiple-active-pairings-for-watch'};
  const unexpectedSameWatch=rows.some(row=>record(row)&&row.watchInstallationScope===recipient.watchInstallationScope&&!isPairingReplacementSource(row,memberId,recipient,now()));
  if(unexpectedSameWatch)return{ok:false,status:'rejected',stage:'server-active-pair-lookup',reason:'active-watch-pair-does-not-match-current-watch-proof'};
  const source=sourcePairs[0];
  let replacementOf:PairingReplacementSource|undefined=source?{
   phoneInstallationScope:String(source.phoneInstallationScope),generation:Number(source.generation),revision:Number(source.revision),pairingBindingSHA256:String(source.pairingBindingSHA256),
  }:undefined;
  stage='server-signed-challenge';
  let replacement=true;
  let challengeResponse=await request('POST',{action:'replace-challenge',phoneInstallationScope:identity.phoneInstallationScope,watchProof:recipient.watchProof});
  // A first-time pair has no active source row. Only the issuer's precise
  // source-missing rejection permits falling back to the ordinary create-only
  // challenge; all other replacement failures remain fail-closed.
  if(!source&&challengeResponse.response.status===403&&record(challengeResponse.payload)&&challengeResponse.payload.error==='WATCH_PAIR_REPLACEMENT_SOURCE_PAIR_INVALID'){
   replacement=false;
   challengeResponse=await request('POST',{action:'challenge',phoneInstallationScope:identity.phoneInstallationScope,watchProof:recipient.watchProof});
  }
  const expectedChallengeSchema=replacement?'soulgolf.watch-pair-replacement-challenge-response.v1':WATCH_PAIRING_CHALLENGE_V1;
  if(!challengeResponse.response.ok||!record(challengeResponse.payload)||challengeResponse.payload.schemaVersion!==expectedChallengeSchema||
    !record(challengeResponse.payload.challenge)||typeof challengeResponse.payload.expiresAt!=='number')return{ok:false,status:challengeResponse.response.status===401||challengeResponse.response.status===403?'rejected':'unavailable',stage,reason:`server-challenge-http-${challengeResponse.response.status}-or-invalid-response`};
  const challengeEnvelope=challengeResponse.payload.challenge as unknown as SignedWatchPairingChallenge;
  const challengePayload=replacement
   ?inspectPairingReplacementChallenge(challengeEnvelope,{memberId,recipient,phoneInstallationScope:identity.phoneInstallationScope,phoneCertificateSHA256:identity.phoneCertificateSHA256,replacementOf,now:now()})
   :inspectPairingChallenge(challengeEnvelope,{memberId,recipient,now:now()});
  if(!challengePayload||challengePayload.expiresAt!==challengeResponse.payload.expiresAt||challengePayload.phoneInstallationScope!==identity.phoneInstallationScope||
    challengePayload.phoneCertificateSHA256!==identity.phoneCertificateSHA256)return{ok:false,status:'rejected'};
  if(replacement){
   const claimed=challengePayload.replacementOf as Record<string,unknown>;
   replacementOf={phoneInstallationScope:String(claimed.phoneInstallationScope),generation:Number(claimed.generation),revision:Number(claimed.revision),pairingBindingSHA256:String(claimed.pairingBindingSHA256)};
  }
  stage='phone-signed-attestation';
  const attested=await createWatchPairEnrollment({memberId,signedChallenge:challengeEnvelope,isCurrent:stillCurrent,identity,replacementOf});
  if(!attested.ok)return{ok:false,status:'unavailable',stage:attested.stage,reason:attested.code};
  if(!stillCurrent()||attested.recipient.watchInstallationScope!==recipient.watchInstallationScope||attested.recipient.pairingBindingSHA256!==recipient.pairingBindingSHA256)return{ok:false,status:'account-changed'};
  stage=replacement?'server-pair-replacement':'server-enrollment';
  const enrollment=await request('POST',{action:replacement?'replace':'enroll',phoneInstallationScope:identity.phoneInstallationScope,challenge:attested.challenge,phoneAttestation:attested.phoneAttestation});
  if(!enrollment.response.ok||!record(enrollment.payload)||
    (replacement?enrollment.payload.schemaVersion!=='soulgolf.watch-pair-replacement-response.v1':enrollment.payload.schemaVersion!=='soulgolf.watch-pair-enrollment-response.v1')||
    (replacement?(!replacementOf||!isCommittedReplacement(enrollment.payload.pairing,identity,recipient,replacementOf,now())):!isServerVerifiedPairRecord(enrollment.payload.pairing,identity,recipient,now(),false)))
    return{ok:false,status:enrollment.response.status===401||enrollment.response.status===403||enrollment.response.status===409?'rejected':'unavailable',stage,reason:`server-enrollment-http-${enrollment.response.status}-or-invalid-response`};
  const created=enrollment.payload.pairing as PairRecord;
  stage='server-active-pair-readback';
  const verify=await request('GET');
  if(!verify.response.ok||!record(verify.payload)||verify.payload.schemaVersion!==1||!Array.isArray(verify.payload.activePairings))return{ok:false,status:'unavailable',stage,reason:`server-readback-http-${verify.response.status}-or-invalid-response`};
  const confirmed=(verify.payload.activePairings as unknown[]).find(row=>isServerVerifiedPairRecord(row,identity,recipient,now())&&
    (row as PairRecord).generation===created.generation&&(row as PairRecord).revision===created.revision) as PairRecord|undefined;
  if(!confirmed)return{ok:false,status:'rejected',stage,reason:'server-active-pair-record-mismatch'};
  if(replacement){
   if((verify.payload.activePairings as unknown[]).some(row=>record(row)&&row.watchInstallationScope===recipient.watchInstallationScope&&row.phoneInstallationScope!==identity.phoneInstallationScope))
    return{ok:false,status:'rejected',stage,reason:'old-watch-pair-still-active-after-replacement'};
   return{ok:true,status:'rebound',generation:Number(confirmed.generation),expiresAt:String(confirmed.expiresAt)};
  }
  return{ok:true,status:'enrolled',generation:Number(confirmed.generation),expiresAt:String(confirmed.expiresAt)};
 }catch(error){return{ok:false,status:error instanceof Error&&error.message==='ACCOUNT_CHANGED'?'account-changed':'unavailable',stage,reason:error instanceof Error&&error.message==='ACCOUNT_CHANGED'?'account-changed-during-request':`${stage}-request-failed`};}
}
