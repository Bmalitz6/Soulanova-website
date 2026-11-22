import {AppState, NativeModules, Platform} from 'react-native';
import {ownerFieldTestEnabled} from './ownerFieldTest';

export const WATCH_PAIRING_CHALLENGE_V1 = 'soulgolf.watch-pair-enrollment.challenge.v1' as const;
export const WATCH_PAIRING_ATTESTATION_V1 = 'soulgolf.watch-pair-enrollment-attestation.v1' as const;
export type SignedWatchPairingChallenge = Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;
export type SignedWatchPairingAttestation = Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;

type PairProof = Readonly<{algorithm:'ECDSA-SHA256';payloadBase64:string;signatureBase64:string}>;
export type PairingRecipient = Readonly<{
  ready:true; watchInstallationScope:string; pairingBindingSHA256:string;
  watchPublicKeyX963Base64:string; watchPublicKeyX963SHA256:string; watchProofSHA256:string; watchProof:PairProof;
  proofVerifiedAt:number; receiverNativeIntegrationCommit:string;
}>;
type NativeBridge={
  readScorecardV2Recipient?:()=>Promise<PairingRecipient|{ready:false;reason?:string}>;
  deviceCacheCreateWatchPairingAttestation?:(config:{developmentProjectRef:'rhkaerduobytsmezllpe';memberId:string;signedChallenge:SignedWatchPairingChallenge})=>Promise<SignedWatchPairingAttestation>;
};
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

/** The native module has verified the Watch signature and live WCSession state. */
export async function readVerifiedPairingRecipient():Promise<PairingRecipient|null>{
 if(Platform.OS!=='ios')return null;
 const bridge=native();if(typeof bridge?.readScorecardV2Recipient!=='function')return null;
 try{
  const value=await bridge.readScorecardV2Recipient();
  if(!value||value.ready!==true||!id(value.watchInstallationScope)||!sha(value.pairingBindingSHA256)||
    !base64(value.watchPublicKeyX963Base64,256)||!sha(value.watchPublicKeyX963SHA256)||!sha(value.watchProofSHA256)||
    !value.watchProof||value.watchProof.algorithm!=='ECDSA-SHA256'||!base64(value.watchProof.payloadBase64,8192)||
    !base64(value.watchProof.signatureBase64,512)||!Number.isSafeInteger(value.proofVerifiedAt)||
    !/^[a-f0-9]{40}$/.test(value.receiverNativeIntegrationCommit))return null;
  return value;
 }catch{return null;}
}

/**
 * Creates an owner-field Development request for Session 4/5's atomic
 * create-only pairing endpoint. The phone signer checks the active verified
 * member, enrolled Secure Enclave identity, current Watch proof, and signed
 * one-use server challenge before emitting the attestation. This function does
 * not call the issuer or activate licensed delivery.
 */
export async function createWatchPairEnrollment(input:{memberId:string;signedChallenge:SignedWatchPairingChallenge;isCurrent:()=>boolean}):Promise<{challenge:SignedWatchPairingChallenge;phoneAttestation:SignedWatchPairingAttestation;recipient:PairingRecipient}|null>{
 if(!ownerFieldTestEnabled||Platform.OS!=='ios'||AppState.currentState!=='active'||!id(input.memberId)||!input.isCurrent())return null;
 const recipient=await readVerifiedPairingRecipient();if(!recipient||!input.isCurrent())return null;
 const challenge=inspectPairingChallenge(input.signedChallenge,{memberId:input.memberId,recipient});if(!challenge)return null;
 const signer=transient();if(typeof signer?.deviceCacheCreateWatchPairingAttestation!=='function')return null;
 try{
  const phoneAttestation=await signer.deviceCacheCreateWatchPairingAttestation({developmentProjectRef:'rhkaerduobytsmezllpe',memberId:input.memberId,signedChallenge:input.signedChallenge});
  if(AppState.currentState!=='active'||!input.isCurrent()||phoneAttestation.algorithm!=='ECDSA-SHA256'||
    !base64(phoneAttestation.payloadBase64,32768)||!base64(phoneAttestation.signatureBase64,512))return null;
  if(!inspectPairingAttestation(phoneAttestation,challenge,{memberId:input.memberId,recipient}))return null;
  const current=await readVerifiedPairingRecipient();
  if(!current||current.watchInstallationScope!==recipient.watchInstallationScope||current.pairingBindingSHA256!==recipient.pairingBindingSHA256)return null;
  return{challenge:input.signedChallenge,phoneAttestation,recipient};
 }catch{return null;}
}
