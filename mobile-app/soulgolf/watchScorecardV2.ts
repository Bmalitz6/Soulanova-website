/**
 * Ephemeral, scorecard-only Watch V2 wire contract.
 * This implementation deliberately accepts synthetic fixtures only. It is not
 * a replacement for Session 5's recipient-bound signed provider permission.
 */
export const WATCH_SCORECARD_V2 = 'soulgolf.watch.scorecard.v2' as const;
export type WatchScorecardV2 = Readonly<{
  type: typeof WATCH_SCORECARD_V2;
  schemaVersion: 2;
  action: 'upsert';
  sourceClass: 'SYNTHETIC_FIXTURE';
  messageId: string;
  sequence: number;
  issuedAt: number;
  observedAt: number;
  sourceExpiresAt: number;
  recipient: Readonly<{
    memberId: string;
    phoneInstallationScope: string;
    watchInstallationScope: string;
    pairingBindingSHA256: string;
  }>;
  course: Readonly<{ id: string; name: string }>;
  tee: Readonly<{ id: string; name: string }>;
  hole: Readonly<{ id: string; number: number; par: number; scorecardDistance: number; distanceUnit: 'yd' | 'm' }>;
  permission: Readonly<{
    mode: 'SYNTHETIC_TEST_ONLY';
    permissionId: string;
    recipientMemberId: string;
    recipientPhoneInstallationScope: string;
    recipientWatchInstallationScope: string;
    recipientPairingBindingSHA256: string;
    courseId: string;
    teeId: string;
    holeId: string;
    allowedFields: readonly ['course.name', 'tee.name', 'hole.number', 'hole.par', 'hole.scorecardDistance'];
    expiresAt: number;
  }>;
}>;

export type WatchScorecardV2State = Readonly<{
  snapshot: WatchScorecardV2 | null;
  status: 'awaiting-authorization' | 'active' | 'expired' | 'invalidated';
  sequence: number;
  seenMessageIds: readonly string[];
}>;
export type WatchScorecardV2Clear = Readonly<{
  type: typeof WATCH_SCORECARD_V2; schemaVersion: 2; action: 'clear'; sourceClass: 'SYNTHETIC_FIXTURE';
  messageId: string; sequence: number; issuedAt: number; reason: 'account-changed'|'course-changed'|'authorization-invalid';
  recipient: WatchScorecardV2['recipient'];
}>;

const ALLOWED_FIELDS = ['course.name', 'tee.name', 'hole.number', 'hole.par', 'hole.scorecardDistance'] as const;
const ownKeys = (v: Record<string, unknown>, expected: readonly string[]) => {
  const actual = Object.keys(v).sort();
  return actual.length === expected.length && actual.every((key, i) => key === [...expected].sort()[i]);
};
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const boundedText = (value: unknown, max: number) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\u0000-\u001f]/.test(value);

export function validateSyntheticWatchScorecardV2(value: unknown, options: {
  now?: number;
  afterSequence?: number;
  seenMessageIds?: readonly string[];
  expectedWatchInstallationScope?: string;
} = {}): value is WatchScorecardV2 {
  if (!record(value) || !ownKeys(value, ['type','schemaVersion','action','sourceClass','messageId','sequence','issuedAt','observedAt','sourceExpiresAt','recipient','course','tee','hole','permission'])) return false;
  const now = options.now ?? Date.now();
  if (value.type !== WATCH_SCORECARD_V2 || value.schemaVersion !== 2 || value.action !== 'upsert' || value.sourceClass !== 'SYNTHETIC_FIXTURE') return false;
  if (!boundedText(value.messageId, 80) || !String(value.messageId).startsWith('fixture-') || !Number.isSafeInteger(value.sequence) || (value.sequence as number) <= (options.afterSequence ?? 0)) return false;
  if (options.seenMessageIds?.includes(value.messageId as string)) return false;
  for (const key of ['issuedAt','observedAt','sourceExpiresAt'] as const) if (!Number.isSafeInteger(value[key])) return false;
  if ((value.observedAt as number) > now + 5000 || (value.issuedAt as number) > now + 5000 || (value.sourceExpiresAt as number) <= now || (value.issuedAt as number) >= (value.sourceExpiresAt as number) || (value.observedAt as number) > (value.sourceExpiresAt as number)) return false;
  if (!record(value.recipient) || !ownKeys(value.recipient, ['memberId','phoneInstallationScope','watchInstallationScope','pairingBindingSHA256'])) return false;
  if (typeof value.recipient.memberId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.recipient.memberId)) return false;
  if (!boundedText(value.recipient.phoneInstallationScope, 100) || !String(value.recipient.phoneInstallationScope).startsWith('fixture-phone-')) return false;
  if (!boundedText(value.recipient.watchInstallationScope, 100) || !/^watch-[a-f0-9-]{36}$|^fixture-watch-[a-z0-9-]+$/.test(String(value.recipient.watchInstallationScope))) return false;
  if (options.expectedWatchInstallationScope && value.recipient.watchInstallationScope !== options.expectedWatchInstallationScope) return false;
  if (typeof value.recipient.pairingBindingSHA256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.recipient.pairingBindingSHA256)) return false;
  if (!record(value.course) || !ownKeys(value.course, ['id','name']) || !boundedText(value.course.id, 80) || !String(value.course.id).startsWith('fixture-') || !boundedText(value.course.name, 80)) return false;
  if (!record(value.tee) || !ownKeys(value.tee, ['id','name']) || !boundedText(value.tee.id, 80) || !String(value.tee.id).startsWith('fixture-') || !boundedText(value.tee.name, 40)) return false;
  if (!record(value.hole) || !ownKeys(value.hole, ['id','number','par','scorecardDistance','distanceUnit']) || !boundedText(value.hole.id, 80) || !String(value.hole.id).startsWith('fixture-')) return false;
  if (!Number.isInteger(value.hole.number) || (value.hole.number as number) < 1 || (value.hole.number as number) > 18 || !Number.isInteger(value.hole.par) || (value.hole.par as number) < 3 || (value.hole.par as number) > 6) return false;
  if (typeof value.hole.scorecardDistance !== 'number' || !Number.isFinite(value.hole.scorecardDistance) || value.hole.scorecardDistance <= 0 || value.hole.scorecardDistance > 1000 || !['yd','m'].includes(String(value.hole.distanceUnit))) return false;
  if (!record(value.permission) || !ownKeys(value.permission, ['mode','permissionId','recipientMemberId','recipientPhoneInstallationScope','recipientWatchInstallationScope','recipientPairingBindingSHA256','courseId','teeId','holeId','allowedFields','expiresAt'])) return false;
  const p = value.permission;
  if (p.mode !== 'SYNTHETIC_TEST_ONLY' || !boundedText(p.permissionId, 100) || !String(p.permissionId).startsWith('fixture-permission-')) return false;
  if (p.recipientMemberId !== value.recipient.memberId || p.recipientPhoneInstallationScope !== value.recipient.phoneInstallationScope || p.recipientWatchInstallationScope !== value.recipient.watchInstallationScope || p.recipientPairingBindingSHA256 !== value.recipient.pairingBindingSHA256) return false;
  if (p.courseId !== value.course.id || p.teeId !== value.tee.id || p.holeId !== value.hole.id) return false;
  if (!Array.isArray(p.allowedFields) || JSON.stringify(p.allowedFields) !== JSON.stringify(ALLOWED_FIELDS) || !Number.isSafeInteger(p.expiresAt) || Number(p.expiresAt) <= now || Number(p.expiresAt) > (value.sourceExpiresAt as number)) return false;
  return true;
}

export function receiveSyntheticWatchScorecardV2(state: WatchScorecardV2State, message: unknown, options: { now?: number; paired: boolean; reachable: boolean; currentMemberId: string | null; currentWatchInstallationScope: string | null }): WatchScorecardV2State {
  const { now = Date.now(), paired, reachable, currentMemberId, currentWatchInstallationScope } = options;
  if (record(message) && message.type === WATCH_SCORECARD_V2 && message.schemaVersion === 2 && message.action === 'clear') {
    const clear = message as unknown as WatchScorecardV2Clear;
    if (!paired || !reachable || !currentWatchInstallationScope || !state.snapshot ||
      !ownKeys(message, ['type','schemaVersion','action','sourceClass','messageId','sequence','issuedAt','reason','recipient']) ||
      clear.sourceClass !== 'SYNTHETIC_FIXTURE' || !boundedText(clear.messageId, 80) || !clear.messageId.startsWith('fixture-clear-') ||
      !Number.isSafeInteger(clear.sequence) || clear.sequence <= state.sequence || !Number.isSafeInteger(clear.issuedAt) || clear.issuedAt > now + 5000 ||
      !['account-changed','course-changed','authorization-invalid'].includes(clear.reason) || !record(clear.recipient) ||
      clear.recipient.memberId !== state.snapshot.recipient.memberId || clear.recipient.watchInstallationScope !== currentWatchInstallationScope ||
      clear.recipient.pairingBindingSHA256 !== state.snapshot.recipient.pairingBindingSHA256) return { ...state, snapshot: null, status: 'invalidated' };
    return { ...state, snapshot: null, status: 'invalidated', sequence: clear.sequence, seenMessageIds: [...state.seenMessageIds, clear.messageId].slice(-64) };
  }
  if (!paired || !reachable || !currentWatchInstallationScope || !currentMemberId || !validateSyntheticWatchScorecardV2(message, { now, afterSequence: state.sequence, seenMessageIds: state.seenMessageIds, expectedWatchInstallationScope: currentWatchInstallationScope })) {
    return { ...state, snapshot: null, status: 'invalidated' };
  }
  if (message.recipient.memberId !== currentMemberId) return { ...state, snapshot: null, status: 'invalidated' };
  return { snapshot: message, status: 'active', sequence: message.sequence, seenMessageIds: [...state.seenMessageIds, message.messageId].slice(-64) };
}

export const emptyWatchScorecardV2State = (): WatchScorecardV2State => ({ snapshot: null, status: 'awaiting-authorization', sequence: 0, seenMessageIds: [] });
