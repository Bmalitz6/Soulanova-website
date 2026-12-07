import type {WatchRoundDeliveryIntent} from './watchRoundDeliveryRetry';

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

export type WatchRoundIntentResult =
  | Readonly<{eligible: true; intent: WatchRoundDeliveryIntent}>
  | Readonly<{eligible: false; reason: 'identity_missing' | 'member_mismatch' | 'course_not_supported' | 'course_id_invalid' | 'tee_id_invalid' | 'round_revision_invalid'}>;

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
  if (!/^[A-Za-z0-9_-]{1,150}$/.test(identity.publicId)) return {eligible: false, reason: 'course_not_supported'};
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
  return {
    eligible: true,
    intent: {
      memberId,
      roundId: identity.roundId,
      publicId: identity.publicId,
      roundRevision: Number.isSafeInteger(identity.serverRevision) && Number(identity.serverRevision) >= 0 ? Number(identity.serverRevision) : 0,
      courseId,
      teeId,
      ...(backTeeId ? {backTeeId} : {}),
      holeNumber: identity.hole,
    },
  };
}
