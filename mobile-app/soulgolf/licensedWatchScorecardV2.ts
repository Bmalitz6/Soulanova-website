import {AppState, NativeModules, Platform} from 'react-native';
import {ownerFieldTestEnabled} from './ownerFieldTest';
import {readVerifiedPairingRecipient} from './watchPairingEnrollmentV1';

export const LICENSED_SCORECARD_WATCH_V2 = 'soulgolf.scorecard-watch.v2' as const;
export const LICENSED_SCORECARD_ALLOWED_FIELDS = [
  'course.id','course.name','tee.id','tee.name','hole.id','hole.number','hole.par','hole.scorecardDistance','hole.distanceUnit',
] as const;

export type SignedScorecardPermission = Readonly<{
  algorithm: 'ECDSA-SHA256';
  payloadBase64: string;
  signatureBase64: string;
}>;
export type ScorecardPermissionPayload = Readonly<{
  schemaVersion: typeof LICENSED_SCORECARD_WATCH_V2;
  memberScope: string;
  phoneInstallationScope: string;
  watchInstallationScope: string;
  pairingBindingSHA256: string;
  pairGeneration: number;
  pairRevision: number;
  roundId: string;
  roundRevision: number;
  sequence: number;
  course: Readonly<{id:string;name:string}>;
  tee: Readonly<{id:string;name:string}>;
  hole: Readonly<{id:string;number:number;par:number;scorecardDistance:number;distanceUnit:'yd'|'m'}>;
  sourcePermissionSHA256:string;
  sourceAcquisitionSHA256:string;
  sourceNormalizedSHA256:string;
  sourceFetchedAt:number;
  sourceExpiresAt:number;
  accessValidUntil:number;
  entitlementRevision:number;
  providerUpdateRevision:number;
  issuedAt:number;
  expiresAt:number;
  allowedFields:typeof LICENSED_SCORECARD_ALLOWED_FIELDS;
  watchPersistence:false;
  serverPersistence:false;
  providerRequests:0;
  paidRequestsAuthorized:0;
}>;

export type LicensedScorecardContext = Readonly<{
  now?:number;
  memberScope:string;
  phoneInstallationScope:string;
  watchInstallationScope:string;
  pairingBindingSHA256:string;
  pairGeneration:number;
  pairRevision:number;
  roundId:string;
  roundRevision:number;
  courseId:string;
  teeId:string;
  holeId:string;
  afterSequence?:number;
  afterPairRevision?:number;
  afterRoundRevision?:number;
  seenDigests?:readonly string[];
}>;

/** Transport bindings for Session 5's signed complete-round permission. The signed
 * envelope remains authoritative; native and Watch independently verify it. */
export type LicensedRound18Context = Readonly<{
  memberScope:string; phoneInstallationScope:string; watchInstallationScope:string;
  pairingBindingSHA256:string; pairGeneration:number; pairRevision:number;
  roundId:string; roundRevision:number; courseId:string; teeId:string; sequence:number;
  holesSnapshotSHA256:string; sourcePermissionSHA256:string; sourceAcquisitionSHA256:string;
  sourceNormalizedSHA256:string; attributionEnvelopeSHA256:string; attributionSourceEvidenceSHA256:string;
  entitlementRevision:number; providerUpdateRevision:number;
  sourceExpiresAt:number; accessValidUntil:number; pairValidUntil:number; roundValidUntil:number;
  entitlementAccessUntil:number; expiresAt:number;
}>;

const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).sort().join(',')===[...keys].sort().join(',');
const bounded=(v:unknown,max:number)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\u0000-\u001f]/.test(v);
const digest=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const safeTime=(v:unknown)=>Number.isSafeInteger(v)&&(v as number)>=0;

/** Structural/binding validation only. The native Watch receiver verifies the ECDSA signature against its pinned Development CA before display. */
export function inspectSignedScorecardPermission(envelope:unknown,context:LicensedScorecardContext):ScorecardPermissionPayload|null{
  if(!isRecord(envelope)||!exact(envelope,['algorithm','payloadBase64','signatureBase64'])||envelope.algorithm!=='ECDSA-SHA256'||typeof envelope.payloadBase64!=='string'||typeof envelope.signatureBase64!=='string')return null;
  if(envelope.payloadBase64.length>32768||envelope.signatureBase64.length>512)return null;
  let raw:string;
  try{raw=atob(envelope.payloadBase64);}catch{return null;}
  if(raw.length===0||raw.length>16384||btoa(raw)!==envelope.payloadBase64)return null;
  let signatureBytes:string;try{signatureBytes=atob(envelope.signatureBase64);}catch{return null;}
  if(signatureBytes.length===0||btoa(signatureBytes)!==envelope.signatureBase64)return null;
  let value:unknown;
  try {
    const utf8 = Array.from(raw, character => `%${character.charCodeAt(0).toString(16).padStart(2, '0')}`).join('');
    value = JSON.parse(decodeURIComponent(utf8));
  } catch { return null; }
  const keys=['schemaVersion','memberScope','phoneInstallationScope','watchInstallationScope','pairingBindingSHA256','pairGeneration','pairRevision','roundId','roundRevision','sequence','course','tee','hole','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256','sourceFetchedAt','sourceExpiresAt','accessValidUntil','entitlementRevision','providerUpdateRevision','issuedAt','expiresAt','allowedFields','watchPersistence','serverPersistence','providerRequests','paidRequestsAuthorized'];
  if(!isRecord(value)||!exact(value,keys)||value.schemaVersion!==LICENSED_SCORECARD_WATCH_V2)return null;
  const p=value as unknown as ScorecardPermissionPayload,now=context.now??Date.now();
  if(![p.memberScope,p.phoneInstallationScope,p.watchInstallationScope,p.roundId].every(v=>bounded(v,150))||p.phoneInstallationScope===p.watchInstallationScope)return null;
  if(!['pairGeneration','pairRevision','roundRevision','sequence'].every(k=>Number.isSafeInteger((p as unknown as Record<string,unknown>)[k])&&((p as unknown as Record<string,number>)[k])>0))return null;
  if(p.sequence<=Math.max(0,context.afterSequence??0)||p.pairGeneration!==context.pairGeneration||p.pairRevision!==context.pairRevision||p.roundRevision!==context.roundRevision||p.pairRevision<(context.afterPairRevision??0)||p.roundRevision<(context.afterRoundRevision??0))return null;
  if(!digest(p.pairingBindingSHA256)||!['sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256'].every(k=>digest((p as unknown as Record<string,unknown>)[k])))return null;
  if(!isRecord(p.course)||!exact(p.course,['id','name'])||!bounded(p.course.id,150)||!bounded(p.course.name,150)||!isRecord(p.tee)||!exact(p.tee,['id','name'])||!bounded(p.tee.id,150)||!bounded(p.tee.name,150)||!isRecord(p.hole)||!exact(p.hole,['id','number','par','scorecardDistance','distanceUnit'])||!bounded(p.hole.id,150))return null;
  if(!Number.isInteger(p.hole.number)||p.hole.number<1||p.hole.number>18||!Number.isInteger(p.hole.par)||p.hole.par<3||p.hole.par>6||!Number.isFinite(p.hole.scorecardDistance)||p.hole.scorecardDistance<=0||p.hole.scorecardDistance>1000||!['yd','m'].includes(p.hole.distanceUnit))return null;
  if(!['sourceFetchedAt','sourceExpiresAt','accessValidUntil','entitlementRevision','providerUpdateRevision','issuedAt','expiresAt'].every(k=>safeTime((p as unknown as Record<string,unknown>)[k])))return null;
  if(p.issuedAt>now+5000||p.sourceFetchedAt>p.issuedAt||p.sourceExpiresAt<=now||p.accessValidUntil<=now||p.expiresAt<=now||p.expiresAt>p.sourceExpiresAt||p.expiresAt>p.accessValidUntil)return null;
  if(JSON.stringify(p.allowedFields)!==JSON.stringify(LICENSED_SCORECARD_ALLOWED_FIELDS)||p.watchPersistence!==false||p.serverPersistence!==false||p.providerRequests!==0||p.paidRequestsAuthorized!==0)return null;
  if(p.memberScope!==context.memberScope||p.phoneInstallationScope!==context.phoneInstallationScope||p.watchInstallationScope!==context.watchInstallationScope||p.pairingBindingSHA256!==context.pairingBindingSHA256||p.roundId!==context.roundId||p.course.id!==context.courseId||p.tee.id!==context.teeId||p.hole.id!==context.holeId)return null;
  const payloadDigest=`${p.sequence}:${p.issuedAt}:${p.sourceNormalizedSHA256}`;
  if(context.seenDigests?.includes(payloadDigest))return null;
  return p;
}

type LicensedBridge={sendLicensedGolfScorecardV2?:(message:Record<string,unknown>)=>Promise<{accepted?:boolean;reason?:string}>};
const nativeBridge=()=>NativeModules.SoulWalkWatchConnectivityModule as LicensedBridge|undefined;
// Explicitly default OFF. No runtime or build setting currently enables licensed transfer.
export const licensedWatchV2Enabled=ownerFieldTestEnabled&&process.env.EXPO_PUBLIC_SOULGOLF_LICENSED_WATCH_V2_ENABLED==='true';

/** Does not manufacture or sign permissions. The Watch performs authoritative signature verification before rendering. */
export async function sendLicensedScorecardPermission(input:{signedPermission:SignedScorecardPermission;context:LicensedScorecardContext;currentMember:()=>string|null;currentSelection:()=>boolean}):Promise<{accepted:boolean;reason?:string}>{
  if(!licensedWatchV2Enabled||Platform.OS!=='ios')return{accepted:false,reason:'licensed-watch-v2-disabled'};
  if(AppState.currentState!=='active'||input.currentMember()!==input.context.memberScope||!input.currentSelection())return{accepted:false,reason:'identity-or-selection-changed'};
  // The issuer's permission is useful only for the currently observed,
  // cryptographically attested Watch. Do not accept a client-supplied Watch ID.
  const recipient=await readVerifiedPairingRecipient();
  if(!recipient||recipient.watchInstallationScope!==input.context.watchInstallationScope||recipient.pairingBindingSHA256!==input.context.pairingBindingSHA256)return{accepted:false,reason:'verified-watch-pairing-unavailable'};
  if(!inspectSignedScorecardPermission(input.signedPermission,input.context))return{accepted:false,reason:'signed-permission-invalid'};
  const bridge=nativeBridge();if(typeof bridge?.sendLicensedGolfScorecardV2!=='function')return{accepted:false,reason:'native-bridge-missing'};
  const context=input.context;
  const reply=await bridge.sendLicensedGolfScorecardV2({type:LICENSED_SCORECARD_WATCH_V2,schemaVersion:2,action:'upsert',signedPermission:input.signedPermission,
    context:{memberScope:context.memberScope,phoneInstallationScope:context.phoneInstallationScope,watchInstallationScope:context.watchInstallationScope,
      pairingBindingSHA256:context.pairingBindingSHA256,pairGeneration:context.pairGeneration,pairRevision:context.pairRevision,
      roundId:context.roundId,roundRevision:context.roundRevision,courseId:context.courseId,teeId:context.teeId,holeId:context.holeId}});
  if(AppState.currentState!=='active'||input.currentMember()!==input.context.memberScope||!input.currentSelection())return{accepted:false,reason:'identity-or-selection-changed'};
  const finalRecipient=await readVerifiedPairingRecipient();
  if(!finalRecipient||finalRecipient.watchInstallationScope!==recipient.watchInstallationScope||finalRecipient.pairingBindingSHA256!==recipient.pairingBindingSHA256)return{accepted:false,reason:'verified-watch-pairing-changed'};
  return reply.accepted===true?{accepted:true}:{accepted:false,reason:reply.reason??'watch-rejected'};
}

/** Sends a Session 5 signed 18-hole permission to the paired Watch. No course
 * facts are assembled from UI state here; native verifies the signature and every
 * recipient/source/revision/expiry binding before WCSession delivery. */
export async function sendLicensedRound18Permission(input:{signedPermission:SignedScorecardPermission;context:LicensedRound18Context;currentMember:()=>string|null;currentRound:()=>string|null;currentSelection:()=>boolean}):Promise<{accepted:boolean;reason?:string}>{
  if(!licensedWatchV2Enabled||Platform.OS!=='ios')return{accepted:false,reason:'licensed-watch-v2-disabled'};
  const c=input.context,raw=c as unknown as Record<string,unknown>;
  const keys=['memberScope','phoneInstallationScope','watchInstallationScope','pairingBindingSHA256','pairGeneration','pairRevision','roundId','roundRevision','courseId','teeId','sequence','holesSnapshotSHA256','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256','attributionEnvelopeSHA256','attributionSourceEvidenceSHA256','entitlementRevision','providerUpdateRevision','sourceExpiresAt','accessValidUntil','pairValidUntil','roundValidUntil','entitlementAccessUntil','expiresAt'];
  if(!isRecord(raw)||!exact(raw,keys)||!keys.every(key=>typeof raw[key]==='string'||safeTime(raw[key]))||
    !['pairGeneration','pairRevision','sequence'].every(key=>Number.isSafeInteger(raw[key])&&(raw[key] as number)>0)||
    !['roundRevision','entitlementRevision','providerUpdateRevision'].every(key=>Number.isSafeInteger(raw[key])&&(raw[key] as number)>=0)||
    !['memberScope','phoneInstallationScope','watchInstallationScope','roundId','courseId','teeId'].every(key=>bounded(raw[key],150))||
    !['pairingBindingSHA256','holesSnapshotSHA256','sourcePermissionSHA256','sourceAcquisitionSHA256','sourceNormalizedSHA256','attributionEnvelopeSHA256','attributionSourceEvidenceSHA256'].every(key=>digest(raw[key]))||
    c.attributionEnvelopeSHA256!==c.sourcePermissionSHA256||
    !['sourceExpiresAt','accessValidUntil','pairValidUntil','roundValidUntil','entitlementAccessUntil','expiresAt'].every(key=>safeTime(raw[key])&&(raw[key] as number)>Date.now())||
    c.expiresAt!==Math.min(c.sourceExpiresAt,c.accessValidUntil,c.pairValidUntil,c.roundValidUntil,c.entitlementAccessUntil))return{accepted:false,reason:'round18-context-invalid'};
  if(AppState.currentState!=='active'||input.currentMember()!==c.memberScope||input.currentRound()!==c.roundId||!input.currentSelection())return{accepted:false,reason:'identity-or-round-selection-changed'};
  const recipient=await readVerifiedPairingRecipient();
  if(!recipient||recipient.watchInstallationScope!==c.watchInstallationScope||recipient.pairingBindingSHA256!==c.pairingBindingSHA256)return{accepted:false,reason:'verified-watch-pairing-unavailable'};
  const bridge=nativeBridge();if(typeof bridge?.sendLicensedGolfScorecardV2!=='function')return{accepted:false,reason:'native-bridge-missing'};
  const reply=await bridge.sendLicensedGolfScorecardV2({type:LICENSED_SCORECARD_WATCH_V2,schemaVersion:2,action:'upsertRound18',signedPermission:input.signedPermission,context:c});
  if(AppState.currentState!=='active'||input.currentMember()!==c.memberScope||input.currentRound()!==c.roundId||!input.currentSelection())return{accepted:false,reason:'identity-or-round-selection-changed'};
  const finalRecipient=await readVerifiedPairingRecipient();
  if(!finalRecipient||finalRecipient.watchInstallationScope!==recipient.watchInstallationScope||finalRecipient.pairingBindingSHA256!==recipient.pairingBindingSHA256)return{accepted:false,reason:'verified-watch-pairing-changed'};
  return reply.accepted===true?{accepted:true}:{accepted:false,reason:reply.reason??'watch-rejected'};
}

export async function clearLicensedScorecardPermission(input:{memberScope:string;roundId:string;sequence:number;currentMember:()=>string|null;reason:'account-changed'|'course-changed'|'authorization-invalid'}):Promise<boolean>{
  // Clearing the previous member's volatile Watch data must remain possible after
  // the phone has switched to another account; clear never reads or exports data.
  if(!licensedWatchV2Enabled||Platform.OS!=='ios'||!input.memberScope)return false;
  const bridge=nativeBridge();if(typeof bridge?.sendLicensedGolfScorecardV2!=='function')return false;
  const result=await bridge.sendLicensedGolfScorecardV2({type:LICENSED_SCORECARD_WATCH_V2,schemaVersion:2,action:'clear',sourceClass:'SIGNED_PERMISSION_CONTEXT',memberScope:input.memberScope,roundId:input.roundId,sequence:input.sequence,issuedAt:Date.now(),reason:input.reason});
  return result.accepted===true;
}
