import {isValidWatchRoundDeliveryIntent,type WatchRoundDeliveryIntent} from './watchRoundDeliveryRetry';

export type PhoneRoundIntentIdentity = Readonly<{
  memberId: string;
  roundId: string;
  publicId: string;
  courseId: string | number;
  teeId: string | number;
  backTeeId?: string | number;
  hole: number;
  serverReady?: boolean;
  serverRevision?: number;
}>;

export type WatchCourseMapContext=Readonly<{explicitRetry?:boolean;publicId:string;teeOptions:readonly Readonly<{courseId:string|number;teeId:string|number;backTeeId?:string|number}>[]}>;

/** A map becoming available may resume only an already-pending intent for the
 * same selected member course/tee. It must never send an older active round
 * merely because a different course preview was opened. */
export function watchCourseMapMatchesActiveRound(context:WatchCourseMapContext,identity:PhoneRoundIntentIdentity|null|undefined):boolean{
 return watchCourseMapMismatch(context,identity)===null;
}

export function watchCourseMapMismatch(context:WatchCourseMapContext,identity:PhoneRoundIntentIdentity|null|undefined):string|null{
 if(!identity)return 'active_round_identity_missing';
 if(!context.publicId||!identity.publicId)return 'public_course_id_missing';
 if(context.publicId!==identity.publicId)return 'public_course_id_mismatch';
 if(!context.teeOptions.length)return 'map_tee_options_missing';
 const course=context.teeOptions.filter(option=>String(option.courseId)===String(identity.courseId));
 if(!course.length)return 'map_course_id_mismatch';
 const tee=course.filter(option=>String(option.teeId)===String(identity.teeId));
 if(!tee.length)return 'map_front_tee_id_mismatch';
 return tee.some(option=>String(option.backTeeId??'')===String(identity.backTeeId??''))?null:'map_back_tee_id_mismatch';
}

export type WatchRoundIntentResult =
  | Readonly<{eligible: true; intent: WatchRoundDeliveryIntent}>
  | Readonly<{eligible: false; reason: 'identity_missing' | 'member_mismatch' | 'course_not_supported' | 'course_id_invalid' | 'tee_id_invalid' | 'round_revision_invalid' | 'delivery_intent_invalid'}>;

// FieldRound preserves provider IDs as string | number. The native V3 bridge
// intentionally accepts only canonical strings, so normalize safe integer IDs
// at this boundary and validate strings against the native safeID contract.
function canonicalSourceId(value: unknown): string | null {
  if (typeof value === 'string') {
    return /^[-A-Za-z0-9_:]{1,150}$/.test(value) ? value : null;
  }
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  return null;
}

export function createWatchRoundDeliveryIntent(
  identity: PhoneRoundIntentIdentity | null | undefined,
  memberId: string,
): WatchRoundIntentResult {
  if (!identity) return {eligible: false, reason: 'identity_missing'};
  if (!memberId || identity.memberId !== memberId) return {eligible: false, reason: 'member_mismatch'};
  if (typeof identity.publicId !== 'string' || !/^[A-Za-z0-9_-]{1,150}$/.test(identity.publicId)) return {eligible: false, reason: 'course_not_supported'};
  const courseId = canonicalSourceId(identity.courseId);
  if (!courseId) return {eligible: false, reason: 'course_id_invalid'};
  const teeId = canonicalSourceId(identity.teeId);
  if (!teeId) return {eligible: false, reason: 'tee_id_invalid'};
  const backTeeId = identity.backTeeId === undefined ? undefined : canonicalSourceId(identity.backTeeId);
  if (identity.backTeeId !== undefined && (!backTeeId || backTeeId === teeId)) return {eligible: false, reason: 'tee_id_invalid'};
  if (typeof identity.roundId !== 'string' || !/^[A-Za-z0-9:_-]{1,150}$/.test(identity.roundId)) {
    return {eligible: false, reason: 'round_revision_invalid'};
  }
  if (!Number.isInteger(identity.hole) || identity.hole < 1 || identity.hole > 18) return {eligible: false, reason: 'round_revision_invalid'};
  const intent={
    memberId,
    roundId: identity.roundId,
    publicId: identity.publicId,
    roundRevision: Number.isSafeInteger(identity.serverRevision) && Number(identity.serverRevision) >= 0 ? Number(identity.serverRevision) : 0,
    courseId,
    teeId,
    ...(backTeeId ? {backTeeId} : {}),
    holeNumber: identity.hole,
  };
  return isValidWatchRoundDeliveryIntent(intent)
    ? {eligible:true,intent}
    : {eligible:false,reason:'delivery_intent_invalid'};
}
