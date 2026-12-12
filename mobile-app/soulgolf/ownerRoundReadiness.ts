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
    selectedCourseId?: string | number | null;
    selectedTeeId?: string | number | null;
  }>,
): Promise<OwnerRoundReadiness> {
  const rounds = await readMemberPhoneRounds(storage, {
    memberId: input.memberId,
    currentMember: input.currentMember,
    sessionCurrent: input.sessionCurrent,
  });
  // When the host has selected a round, mirror the Watch recovery identity:
  // member-scoped round ID + Stony Ford provider ID + exact selected course/tee
  // IDs. Display labels are presentation data and may differ from provider names.
  const selected = input.selectedRoundId
    ? rounds.find(round => round.id === input.selectedRoundId && round.publicId === '2XS4FGGP' &&
      (input.selectedCourseId == null || String(round.courseId) === String(input.selectedCourseId)) &&
      (input.selectedTeeId == null || String(round.teeId) === String(input.selectedTeeId)))
    : rounds.filter(round => isStonyFordWhiteRound(round) && !round.deletion)
      .find(round => !round.completedAt) ?? rounds.find(isStonyFordWhiteRound);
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
