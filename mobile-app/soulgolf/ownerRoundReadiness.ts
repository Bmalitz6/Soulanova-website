import {readMemberPhoneRounds, type PhoneFieldRoundStorage} from './phoneRoundStorage';
import {isPhoneRoundServerReady} from './roundSync';
import type {FieldRound} from './fieldRound';

export type OwnerRoundReadiness = Readonly<{
  course: string;
  tee: string;
  activeIncomplete: boolean;
  serverRevisionValid: boolean;
  pendingScoreEventCount: number | null;
  ready: boolean;
}>;

/** Reads the existing member-scoped native vault and encrypted journal; never syncs or writes. */
export async function readOwnerStonyFordReadiness(
  storage: PhoneFieldRoundStorage | undefined,
  input: Readonly<{
    memberId: string;
    currentMember: () => string | null;
    sessionCurrent: () => boolean;
    selectedRoundId?: string | null;
  }>,
): Promise<OwnerRoundReadiness> {
  const rounds = await readMemberPhoneRounds(storage, {
    memberId: input.memberId,
    currentMember: input.currentMember,
    sessionCurrent: input.sessionCurrent,
  });
  const candidates = rounds.filter(round => isStonyFordWhiteRound(round) && !round.deletion);
  const selected = input.selectedRoundId
    ? candidates.find(round => round.id === input.selectedRoundId)
    : candidates.find(round => !round.completedAt) ?? candidates[0];
  if (!selected) {
    return Object.freeze({
      course: 'Unavailable',
      tee: 'Unavailable',
      activeIncomplete: false,
      serverRevisionValid: false,
      pendingScoreEventCount: null,
      ready: false,
    });
  }
  if (input.currentMember() !== input.memberId || !input.sessionCurrent()) {
    throw new Error('Member session changed while reading readiness.');
  }
  const activeIncomplete = !selected.completedAt && !selected.deletion;
  const serverRevisionValid = selected.sync === 'saved' &&
    Number.isSafeInteger(selected.serverRevision) && Number(selected.serverRevision) >= 0;
  const pendingScoreEventCount = (selected.pendingEvents ?? []).length;
  const ready = isPhoneRoundServerReady(selected);
  return Object.freeze({
    course: selected.courseName,
    tee: selected.teeName,
    activeIncomplete,
    serverRevisionValid,
    pendingScoreEventCount,
    ready,
  });
}

/** Narrow type guard shared with tests and the owner-only view. */
export function isStonyFordWhiteRound(round: FieldRound): boolean {
  return round.publicId === '2XS4FGGP' && /stony\s+ford/i.test(round.courseName) && /^white(?:\b|\s)/i.test(round.teeName);
}
