/**
 * Native mirror of the approved web SoulWalk training rules in
 * Soulanova-website/app/walking/training.mjs. Keep schedules, profiles,
 * phase boundaries, and cue times aligned when either implementation changes.
 */
export const briskMinutes = Object.freeze([5, 7, 9, 11, 13, 15, 18, 20, 23, 26, 28, 30] as const);

export const treadmillLevels = Object.freeze({
  beginner: Object.freeze({
    label: 'Beginner',
    phases: Object.freeze({
      warmup: Object.freeze({ speed: [1.5, 2.0], incline: [0, 0] }),
      steady: Object.freeze({ speed: [2.0, 2.8], incline: [0, 1] }),
      brisk: Object.freeze({ speed: [2.5, 3.3], incline: [0, 2] }),
      cooldown: Object.freeze({ speed: [1.5, 2.0], incline: [0, 0] }),
    }),
  }),
  intermediate: Object.freeze({
    label: 'Intermediate',
    phases: Object.freeze({
      warmup: Object.freeze({ speed: [2.0, 2.5], incline: [0, 1] }),
      steady: Object.freeze({ speed: [2.8, 3.4], incline: [1, 2] }),
      brisk: Object.freeze({ speed: [3.3, 3.8], incline: [2, 4] }),
      cooldown: Object.freeze({ speed: [2.0, 2.5], incline: [0, 0] }),
    }),
  }),
  advanced: Object.freeze({
    label: 'Advanced',
    phases: Object.freeze({
      warmup: Object.freeze({ speed: [2.5, 3.0], incline: [0, 1] }),
      steady: Object.freeze({ speed: [3.3, 3.8], incline: [2, 4] }),
      brisk: Object.freeze({ speed: [3.8, 4.3], incline: [4, 6] }),
      cooldown: Object.freeze({ speed: [2.0, 2.7], incline: [0, 0] }),
    }),
  }),
});

export const outdoorEffortGuidance = Object.freeze({
  beginner: Object.freeze({warmup:'Easy, conversational pace',steady:'Comfortable, steady steps',brisk:'Purposeful, still able to talk',cooldown:'Ease back to comfortable pace'}),
  intermediate: Object.freeze({warmup:'Easy, settled breathing',steady:'Brisk but controlled',brisk:'Strong, sustainable effort',cooldown:'Ease back gradually'}),
  advanced: Object.freeze({warmup:'Relaxed, steady steps',steady:'Purposeful, moderately brisk',brisk:'Challenging, sustainable effort',cooldown:'Ease down to a relaxed pace'}),
});

export type WalkPhase = 'warmup' | 'steady' | 'brisk' | 'cooldown';
export type TreadmillLevel = keyof typeof treadmillLevels;
export type WalkCue = 'brisk' | 'halfway' | 'cooldown' | 'finish';
const phases: readonly WalkPhase[] = ['warmup', 'steady', 'brisk', 'cooldown'];

export function totalWalkSeconds(weekIndex: number): number {
  if (!Number.isInteger(weekIndex) || weekIndex < 0 || weekIndex >= briskMinutes.length) {
    throw new RangeError('Week index must be from 0 through 11.');
  }
  return 600 + briskMinutes[weekIndex] * 60;
}

export function phaseAt(weekIndex: number, elapsedSeconds: number): {
  current: WalkPhase | null;
  next: WalkPhase | null;
  total: number;
} {
  const total = totalWalkSeconds(weekIndex);
  const coreEnd = total - 300;
  const steadyEnd = 300 + Math.ceil((coreEnd - 300) / 2);
  const elapsed = Math.max(0, Math.min(total, Number(elapsedSeconds) || 0));
  if (elapsed >= total) return { current: null, next: null, total };
  const index = elapsed < 300 ? 0 : elapsed < steadyEnd ? 1 : elapsed < coreEnd ? 2 : 3;
  return { current: phases[index], next: phases[index + 1] || null, total };
}

export function coachingMilestones(totalSeconds: number): readonly { at: number; cue: WalkCue }[] {
  return [
    { at: 300, cue: 'brisk' },
    { at: Math.ceil(totalSeconds / 2), cue: 'halfway' },
    { at: totalSeconds - 300, cue: 'cooldown' },
    { at: totalSeconds, cue: 'finish' },
  ];
}
