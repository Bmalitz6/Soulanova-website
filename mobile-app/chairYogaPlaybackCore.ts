import programsJson from './assets/chair-yoga/source/chair-yoga-programs.json';
import catalogJson from './assets/chair-yoga/source/catalog.json';
import narrationJson from './assets/chair-yoga/source/narration-drafts.json';
import { chairYogaMediaUri } from './chairYogaAccess';

export type ChairYogaLevelId = 'beginner' | 'intermediate' | 'advanced';
export type ChairYogaMovement = {
  id: string;
  name: string;
  position: number;
  videoUrl: string;
  thumbnailUrl: string;
  durationSeconds: number;
  sha256: string;
};
export type ChairYogaWorkout = {
  id: string;
  title: string;
  emphasis: string;
  designNote: string;
  movementIds: string[];
  approvalStatus: string;
};
export type ChairYogaLevel = { id: ChairYogaLevelId; name: string; description: string; workouts: ChairYogaWorkout[] };
type AudioTrack = { audioUrl?: string | null; audioSha256?: string | null; audioStatus?: string; ownerApproved?: boolean; script?: string };
type NarrationDraft = { movementId: string; movementName: string; script: string; loopScripts?: Record<string, AudioTrack> };
type ProgramsData = { levels: ChairYogaLevel[]; playback: { loopCountsByLevel: Record<ChairYogaLevelId, number>; transitionDurationSeconds: number } };
type CatalogData = { movements: ChairYogaMovement[] };
type NarrationData = { drafts: NarrationDraft[]; levelOpenings?: Record<ChairYogaLevelId, AudioTrack>; levelClosings?: Record<ChairYogaLevelId, AudioTrack> };

export const CHAIR_YOGA_PROGRAMS = programsJson as unknown as ProgramsData;
export const CHAIR_YOGA_CATALOG = catalogJson as unknown as CatalogData;
export const CHAIR_YOGA_NARRATION = narrationJson as unknown as NarrationData;
export const CHAIR_YOGA_LOOPS = CHAIR_YOGA_PROGRAMS.playback.loopCountsByLevel;
export const CHAIR_YOGA_TRANSITION_SECONDS = CHAIR_YOGA_PROGRAMS.playback.transitionDurationSeconds;

const movementsById = new Map(CHAIR_YOGA_CATALOG.movements.map(item => [item.id, item]));
const narrationById = new Map(CHAIR_YOGA_NARRATION.drafts.map(item => [item.movementId, item]));

export function chairYogaMovement(id: string): ChairYogaMovement | null {
  return movementsById.get(id) ?? null;
}

export function chairYogaWorkoutMovements(workout: ChairYogaWorkout): ChairYogaMovement[] {
  return workout.movementIds.map(id => movementsById.get(id)).filter((item): item is ChairYogaMovement => Boolean(item));
}

export function chairYogaLoopCount(level: ChairYogaLevelId): number {
  return CHAIR_YOGA_LOOPS[level];
}

export type NarrationSelection = {
  status: 'approved' | 'pending-review-preview' | 'not-approved' | 'not-generated';
  uri: string | null;
  script: string | null;
};

export function selectChairYogaNarration(
  movementId: string,
  pass: number,
  mediaBaseUrl: string | null,
  allowPendingReview: boolean,
): NarrationSelection {
  const movement = narrationById.get(movementId);
  const track = movement?.loopScripts?.[String(pass)];
  if (!track || !track.audioUrl) return { status: 'not-generated', uri: null, script: movement?.script ?? null };
  if (!/^[a-f0-9]{64}$/i.test(track.audioSha256 ?? '')) return { status: 'not-approved', uri: null, script: movement?.script ?? null };
  const approved = track.audioStatus === 'owner-approved' && track.ownerApproved === true;
  const pendingPreview = allowPendingReview && track.audioStatus === 'generated_pending_owner_review';
  if (!approved && !pendingPreview) {
    return { status: track.audioStatus === 'not_generated_generation_authorized' ? 'not-generated' : 'not-approved', uri: null, script: movement?.script ?? null };
  }
  const uri = mediaBaseUrl ? chairYogaMediaUri(track.audioUrl, mediaBaseUrl) : null;
  if (!uri) return { status: 'not-approved', uri: null, script: movement?.script ?? null };
  return { status: approved ? 'approved' : 'pending-review-preview', uri, script: movement?.script ?? null };
}

export function chairYogaVideoUri(movement: ChairYogaMovement, mediaBaseUrl: string): string | null {
  return chairYogaMediaUri(movement.videoUrl, mediaBaseUrl);
}

export function chairYogaImageUri(movement: ChairYogaMovement, mediaBaseUrl: string): string | null {
  return chairYogaMediaUri(movement.thumbnailUrl, mediaBaseUrl);
}

export function chairYogaTransitionTarget(movementIndex: number, movementCount: number): number | null {
  return movementIndex + 1 < movementCount ? movementIndex + 1 : null;
}
