import type { StrengthExerciseId } from './strengthLibraryCatalog';

export type StrengthLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export type StrengthWorkoutExercise = {
  exerciseId: StrengthExerciseId;
  sets: number;
  reps: string;
  restSeconds: number;
  instruction: string;
};

export type StrengthWorkoutPlan = {
  id: string;
  thumbnailExerciseId: StrengthExerciseId;
  level: StrengthLevel;
  title: string;
  description: string;
  guidance: string;
  estimatedMinutes: number;
  exercises: StrengthWorkoutExercise[];
};

type WorkoutSpec = {
  id: string;
  title: string;
  description: string;
  exerciseIds: StrengthExerciseId[];
  mainSets: number;
  accessorySets: number;
  mainReps: string;
  accessoryReps: string;
  restSeconds: number;
  accessoryRestSeconds: number;
};

const guidance: Record<StrengthLevel, string> = {
  Beginner: 'Choose a comfortable load and keep each repetition smooth. Take extra rest whenever you need it.',
  Intermediate: 'Use a load you can control through every repetition. Use support for balance where helpful.',
  Advanced: 'Advanced describes the routine volume and movement mix, not a required weight. Keep reps controlled and extend rest as needed.',
};

export const STRENGTH_MOVEMENT_INSTRUCTIONS: Record<StrengthExerciseId, string> = {
  'STR-001': 'Stand tall with the dumbbells at your sides. Lift your shoulders toward your ears, then lower them slowly.',
  'STR-020': 'Brace your upper arm against your inner thigh. Curl the dumbbell toward your shoulder and lower with control; switch arms.',
  'STR-036': 'Curl without swinging your torso and lower with control; repeat on both sides.',
  'STR-045': 'Hinge comfortably at your hips, open your arms with soft elbows, and return slowly.',
  'STR-053': 'On an incline bench, press both dumbbells smoothly upward, then lower them with control.',
  'STR-056': 'Raise the dumbbells smoothly with soft elbows and stop at a comfortable height.',
  'STR-057': 'Stand tall, rise onto your toes, then lower slowly. Use stable support if balance feels uncertain.',
  'STR-058': 'Hold one dumbbell close to your chest. Sit down with control, then stand tall.',
  'STR-061': 'Press the dumbbells overhead with control, then lower them to shoulder level without arching your back.',
  'STR-087': 'Keep your hips steady and bend your torso gently to one side, then return upright.',
  'STR-091': 'Follow the left-side split-squat demonstration. Lower and rise with control, using support if needed.',
  'STR-092': 'Sit upright and hold a dumbbell at chest level. Rotate your torso gently from side to side.',
  'STR-104': 'Follow the right-side split-squat demonstration. Lower and rise with control, using support if needed.',
  'STR-112': 'On an incline bench, press both dumbbells smoothly upward, then lower them with control.',
  'STR-114': 'Keep the dumbbells close together and press steadily through the full comfortable range.',
  'STR-115': 'Press the dumbbells overhead with a steady trunk, then lower them to shoulder level. Stop before discomfort.',
  'STR-117': 'Keep your hips steady and bend your torso gently to one side, then return upright.',
};

const specs: Record<StrengthLevel, WorkoutSpec[]> = {
  Beginner: [
    { id: 'beginner-foundations', title: 'Strength Foundations', description: 'A five-movement full-body routine for foundational strength practice.', exerciseIds: ['STR-058', 'STR-112', 'STR-036', 'STR-057', 'STR-092'], mainSets: 2, accessorySets: 2, mainReps: '8–10', accessoryReps: '8–10 each side', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'beginner-squat-and-press', title: 'Squat & Press Basics', description: 'Practice a steady squat, overhead press, and simple arm work.', exerciseIds: ['STR-058', 'STR-115', 'STR-020', 'STR-087', 'STR-057'], mainSets: 2, accessorySets: 1, mainReps: '8–10', accessoryReps: '8 each side', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'beginner-balanced-legs', title: 'Supported Leg Strength', description: 'Build lower-body practice with a balanced upper-body sequence.', exerciseIds: ['STR-091', 'STR-104', 'STR-112', 'STR-036', 'STR-057'], mainSets: 1, accessorySets: 2, mainReps: '6 each side', accessoryReps: '8–10', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'beginner-chest-and-arms', title: 'Chest & Arms', description: 'A gentle pressing and arm-strength session with core rotation.', exerciseIds: ['STR-058', 'STR-053', 'STR-061', 'STR-020', 'STR-092'], mainSets: 2, accessorySets: 1, mainReps: '8', accessoryReps: '8 each side', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'beginner-standing-strength', title: 'Standing Strength & Balance', description: 'A mostly standing sequence with paired side-bend variations.', exerciseIds: ['STR-057', 'STR-058', 'STR-056', 'STR-036', 'STR-117', 'STR-087'], mainSets: 1, accessorySets: 2, mainReps: '8–10', accessoryReps: '8 each side', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'beginner-back-and-chest', title: 'Back & Chest Essentials', description: 'Combine controlled reverse-fly and chest pressing practice.', exerciseIds: ['STR-058', 'STR-112', 'STR-045', 'STR-020'], mainSets: 2, accessorySets: 2, mainReps: '8–10', accessoryReps: '8–10 each arm', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'beginner-single-side', title: 'Supported Side-to-Side Strength', description: 'Train each demonstrated split-squat side with stable upper-body work.', exerciseIds: ['STR-091', 'STR-104', 'STR-115', 'STR-057', 'STR-036'], mainSets: 1, accessorySets: 2, mainReps: '6 each side', accessoryReps: '8–10', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'beginner-shoulder-control', title: 'Shoulder Control', description: 'Use light, controlled shoulder movements alongside simple lower-body work.', exerciseIds: ['STR-058', 'STR-061', 'STR-056', 'STR-020', 'STR-092'], mainSets: 2, accessorySets: 1, mainReps: '8', accessoryReps: '8 each side', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'beginner-calf-and-core', title: 'Calves & Core', description: 'Pair a supported calf raise with squat, arm, and gentle side-bend practice.', exerciseIds: ['STR-057', 'STR-058', 'STR-112', 'STR-087', 'STR-117', 'STR-036'], mainSets: 2, accessorySets: 1, mainReps: '8–10', accessoryReps: '8 each side', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'beginner-pressing-practice', title: 'Pressing Practice', description: 'Practice controlled pressing patterns at a comfortable pace.', exerciseIds: ['STR-058', 'STR-053', 'STR-045', 'STR-115'], mainSets: 2, accessorySets: 1, mainReps: '8', accessoryReps: '8–10', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'beginner-supported-strength', title: 'Supported Full Body', description: 'Balance split-squat practice with shoulder and arm movements.', exerciseIds: ['STR-091', 'STR-104', 'STR-056', 'STR-020', 'STR-057'], mainSets: 1, accessorySets: 2, mainReps: '6 each side', accessoryReps: '8–10', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'beginner-full-body-flow', title: 'Full-Body Flow', description: 'Finish the beginner series with squat, press, arms, side bends, and calves.', exerciseIds: ['STR-058', 'STR-114', 'STR-036', 'STR-117', 'STR-087', 'STR-057'], mainSets: 2, accessorySets: 1, mainReps: '8–10', accessoryReps: '8 each side', restSeconds: 75, accessoryRestSeconds: 60 },
  ],
  Intermediate: [
    { id: 'intermediate-strength-balance', title: 'Strength & Balance', description: 'The original balanced routine with controlled split-squat sides and upper-body work.', exerciseIds: ['STR-091', 'STR-104', 'STR-053', 'STR-115', 'STR-045', 'STR-020', 'STR-087'], mainSets: 2, accessorySets: 2, mainReps: '8', accessoryReps: '8–10', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'intermediate-press-and-pull', title: 'Press & Pull Builder', description: 'Alternate pressing patterns with shoulder, arm, and paired core work.', exerciseIds: ['STR-058', 'STR-114', 'STR-056', 'STR-020', 'STR-087', 'STR-117'], mainSets: 3, accessorySets: 2, mainReps: '8–10', accessoryReps: '10', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'intermediate-unilateral-control', title: 'Unilateral Control', description: 'Train both demonstrated split-squat sides with distinct upper-body patterns.', exerciseIds: ['STR-091', 'STR-104', 'STR-112', 'STR-061', 'STR-036', 'STR-092'], mainSets: 2, accessorySets: 3, mainReps: '8 each side', accessoryReps: '10', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'intermediate-lower-body-mix', title: 'Lower-Body Mix', description: 'Combine squat, calf, and upper-body movements in a moderate-volume session.', exerciseIds: ['STR-058', 'STR-053', 'STR-045', 'STR-115', 'STR-057'], mainSets: 3, accessorySets: 2, mainReps: '10', accessoryReps: '10–12', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'intermediate-shoulder-arm', title: 'Shoulder & Arm Strength', description: 'A focused shoulder sequence with arm work and balanced trunk variations.', exerciseIds: ['STR-058', 'STR-061', 'STR-056', 'STR-020', 'STR-087', 'STR-117'], mainSets: 3, accessorySets: 2, mainReps: '8–10', accessoryReps: '10', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'intermediate-full-body-pairing', title: 'Full-Body Pairing', description: 'Pair unilateral leg practice with pressing, arms, and calf raises.', exerciseIds: ['STR-091', 'STR-104', 'STR-114', 'STR-115', 'STR-020', 'STR-057'], mainSets: 2, accessorySets: 3, mainReps: '8 each side', accessoryReps: '10', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'intermediate-chest-back', title: 'Chest & Back Volume', description: 'Use incline pressing and reverse-fly demonstrations with core and arm work.', exerciseIds: ['STR-058', 'STR-112', 'STR-045', 'STR-056', 'STR-036', 'STR-092'], mainSets: 3, accessorySets: 2, mainReps: '8–10', accessoryReps: '10', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'intermediate-side-to-side', title: 'Side-to-Side Strength', description: 'Balance split-squat sides with pressing and the paired side-bend variations.', exerciseIds: ['STR-091', 'STR-104', 'STR-053', 'STR-061', 'STR-087', 'STR-117'], mainSets: 2, accessorySets: 3, mainReps: '8 each side', accessoryReps: '10', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'intermediate-chest-shoulders', title: 'Chest & Shoulder Circuit', description: 'A moderate pressing sequence with back and arm movements between sets.', exerciseIds: ['STR-058', 'STR-114', 'STR-115', 'STR-045', 'STR-020'], mainSets: 3, accessorySets: 2, mainReps: '8–10', accessoryReps: '10–12', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'intermediate-legs-core', title: 'Legs & Core Balance', description: 'Combine lower-body demonstrations with shoulder and matched side-bend work.', exerciseIds: ['STR-057', 'STR-058', 'STR-112', 'STR-056', 'STR-087', 'STR-117'], mainSets: 3, accessorySets: 2, mainReps: '10', accessoryReps: '10 each side', restSeconds: 75, accessoryRestSeconds: 60 },
    { id: 'intermediate-strength-control', title: 'Strength & Control', description: 'A controlled workout mixing reverse pressing, overhead pressing, arms, and core.', exerciseIds: ['STR-091', 'STR-104', 'STR-061', 'STR-115', 'STR-036', 'STR-092'], mainSets: 3, accessorySets: 2, mainReps: '8 each side', accessoryReps: '10', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'intermediate-total-body', title: 'Total-Body Builder', description: 'Close the series with varied chest presses, back, arms, and calf work.', exerciseIds: ['STR-058', 'STR-053', 'STR-114', 'STR-045', 'STR-020', 'STR-057'], mainSets: 3, accessorySets: 2, mainReps: '8–10', accessoryReps: '10–12', restSeconds: 75, accessoryRestSeconds: 60 },
  ],
  Advanced: [
    { id: 'advanced-strength-control', title: 'Strength & Control', description: 'The original longer full-body plan with unilateral, pressing, shoulder, and core work.', exerciseIds: ['STR-091', 'STR-104', 'STR-114', 'STR-115', 'STR-056', 'STR-045', 'STR-092', 'STR-001'], mainSets: 3, accessorySets: 3, mainReps: '8–10', accessoryReps: '10–12', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-squat-press', title: 'Squat & Press Progression', description: 'A higher-volume squat and pressing session with arms and balanced side bends.', exerciseIds: ['STR-058', 'STR-053', 'STR-061', 'STR-056', 'STR-020', 'STR-087', 'STR-117', 'STR-057'], mainSets: 4, accessorySets: 3, mainReps: '8–10', accessoryReps: '10–12', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-unilateral-volume', title: 'Unilateral Volume', description: 'Higher set volume for both split-squat sides, followed by controlled upper-body work.', exerciseIds: ['STR-091', 'STR-104', 'STR-112', 'STR-115', 'STR-045', 'STR-036', 'STR-092'], mainSets: 3, accessorySets: 4, mainReps: '8 each side', accessoryReps: '10–12', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-shoulder-complex', title: 'Shoulder Strength Mix', description: 'A longer shoulder and arm session supported by squat, back, and calf work.', exerciseIds: ['STR-058', 'STR-114', 'STR-056', 'STR-045', 'STR-020', 'STR-001', 'STR-057'], mainSets: 4, accessorySets: 3, mainReps: '8–10', accessoryReps: '10–12', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-side-balance', title: 'Side-to-Side Strength', description: 'Pair both split-squat sides and both side-bend variations for balanced practice.', exerciseIds: ['STR-091', 'STR-104', 'STR-053', 'STR-061', 'STR-087', 'STR-117', 'STR-036'], mainSets: 3, accessorySets: 4, mainReps: '8 each side', accessoryReps: '10', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-pressing-volume', title: 'Pressing Volume', description: 'Combine the verified squeeze and incline press options with shoulder and arm work.', exerciseIds: ['STR-058', 'STR-112', 'STR-114', 'STR-115', 'STR-056', 'STR-020', 'STR-092'], mainSets: 4, accessorySets: 3, mainReps: '8–10', accessoryReps: '10–12', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-full-body-balance', title: 'Full-Body Balance', description: 'A broad routine balancing unilateral legs, shoulders, back, shrugs, and calves.', exerciseIds: ['STR-091', 'STR-104', 'STR-061', 'STR-056', 'STR-045', 'STR-001', 'STR-057'], mainSets: 3, accessorySets: 4, mainReps: '8 each side', accessoryReps: '10–12', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-core-and-press', title: 'Core & Press Strength', description: 'Mix chest and shoulder pressing with paired side bends and controlled rotations.', exerciseIds: ['STR-058', 'STR-053', 'STR-114', 'STR-036', 'STR-087', 'STR-117', 'STR-092'], mainSets: 4, accessorySets: 3, mainReps: '8–10', accessoryReps: '10 each side', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-upper-lower', title: 'Upper & Lower Strength', description: 'Balance split-squat practice with alternating chest, shoulder, back, and arm work.', exerciseIds: ['STR-091', 'STR-104', 'STR-112', 'STR-115', 'STR-056', 'STR-045', 'STR-020'], mainSets: 3, accessorySets: 4, mainReps: '8 each side', accessoryReps: '10–12', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-standing-power', title: 'Standing Strength Series', description: 'A standing-focused set sequence with shrugs, shoulders, arms, squats, and calves.', exerciseIds: ['STR-058', 'STR-061', 'STR-114', 'STR-056', 'STR-036', 'STR-001', 'STR-057'], mainSets: 4, accessorySets: 3, mainReps: '8–10', accessoryReps: '10–12', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-balanced-volume', title: 'Balanced Strength Volume', description: 'Higher-volume unilateral and pressing work balanced with paired core variations.', exerciseIds: ['STR-091', 'STR-104', 'STR-053', 'STR-115', 'STR-045', 'STR-087', 'STR-117', 'STR-092'], mainSets: 3, accessorySets: 4, mainReps: '8 each side', accessoryReps: '10–12', restSeconds: 90, accessoryRestSeconds: 60 },
    { id: 'advanced-total-body-finish', title: 'Total-Body Strength Finish', description: 'The longest plan combines lower-body, chest, shoulders, arms, and calf demonstrations.', exerciseIds: ['STR-058', 'STR-112', 'STR-061', 'STR-114', 'STR-056', 'STR-020', 'STR-057', 'STR-001'], mainSets: 4, accessorySets: 3, mainReps: '8–10', accessoryReps: '10–12', restSeconds: 90, accessoryRestSeconds: 60 },
  ],
};

function estimateMinutes(exercises: StrengthWorkoutExercise[]) {
  const warmupAndCooldownMinutes = 320 * 2 / 60;
  const movementMinutes = exercises.reduce((sum, exercise) => {
    const activeSeconds = exercise.sets * 35;
    const rest = Math.max(0, exercise.sets - 1) * exercise.restSeconds;
    return sum + (activeSeconds + rest + 20) / 60;
  }, 0);
  return Math.round(warmupAndCooldownMinutes + movementMinutes);
}

function buildPlan(level: StrengthLevel, spec: WorkoutSpec, thumbnailExerciseId: StrengthExerciseId): StrengthWorkoutPlan {
  const exercises = spec.exerciseIds.map((exerciseId, index) => ({
    exerciseId,
    sets: index === 0 || (
      (exerciseId === 'STR-091' && spec.exerciseIds.includes('STR-104')) ||
      (exerciseId === 'STR-104' && spec.exerciseIds.includes('STR-091'))
    ) ? spec.mainSets : spec.accessorySets,
    reps: exerciseId === 'STR-091' || exerciseId === 'STR-104'
      ? spec.mainReps.includes('each side') ? spec.mainReps : `${spec.mainReps} · each side`
      : exerciseId === 'STR-087' || exerciseId === 'STR-117' || exerciseId === 'STR-092'
        ? spec.accessoryReps.includes('each side') ? spec.accessoryReps : `${spec.accessoryReps} each side`
        : index === 0 ? spec.mainReps : spec.accessoryReps,
    restSeconds: index === 0 || exerciseId === 'STR-091' || exerciseId === 'STR-104' ? spec.restSeconds : spec.accessoryRestSeconds,
    instruction: STRENGTH_MOVEMENT_INSTRUCTIONS[exerciseId],
  }));
  return {
    id: spec.id,
    thumbnailExerciseId,
    level,
    title: spec.title,
    description: spec.description,
    guidance: guidance[level],
    estimatedMinutes: estimateMinutes(exercises),
    exercises,
  };
}

function buildLevelLibrary(level: StrengthLevel): StrengthWorkoutPlan[] {
  const usage = new Map<StrengthExerciseId, number>();
  return specs[level].map((spec, planIndex) => {
    const exerciseIds = spec.exerciseIds;
    const start = (planIndex * 5 + 1) % exerciseIds.length;
    const featuredExerciseId = [...exerciseIds].sort((left, right) => {
      const usageDiff = (usage.get(left) ?? 0) - (usage.get(right) ?? 0);
      if (usageDiff) return usageDiff;
      return (exerciseIds.indexOf(left) - start + exerciseIds.length) % exerciseIds.length
        - (exerciseIds.indexOf(right) - start + exerciseIds.length) % exerciseIds.length;
    })[0];
    usage.set(featuredExerciseId, (usage.get(featuredExerciseId) ?? 0) + 1);
    return buildPlan(level, spec, featuredExerciseId);
  });
}

export const STRENGTH_WORKOUT_LIBRARY: Record<StrengthLevel, StrengthWorkoutPlan[]> = {
  Beginner: buildLevelLibrary('Beginner'),
  Intermediate: buildLevelLibrary('Intermediate'),
  Advanced: buildLevelLibrary('Advanced'),
};

const legacyBaselinePlans: Record<StrengthLevel, StrengthWorkoutPlan> = {
  Beginner: {
    id: 'beginner-foundations', thumbnailExerciseId: 'STR-112', level: 'Beginner', title: 'Strength Foundations',
    description: 'A steady full-body introduction with five familiar movements.',
    guidance: 'Begin with a comfortable load. Keep each repetition smooth, and take extra rest whenever you need it.',
    estimatedMinutes: 0,
    exercises: [
      { exerciseId: 'STR-058', sets: 2, reps: '8–10', restSeconds: 75, instruction: 'Hold one dumbbell close to your chest. Sit down with control, then stand tall.' },
      { exerciseId: 'STR-112', sets: 2, reps: '8–10', restSeconds: 75, instruction: 'Press both dumbbells smoothly and keep the movement within a comfortable range.' },
      { exerciseId: 'STR-036', sets: 2, reps: '8–10', restSeconds: 60, instruction: 'Keep your upper arms quiet and curl without swinging your torso.' },
      { exerciseId: 'STR-057', sets: 2, reps: '10–12', restSeconds: 60, instruction: 'Rise onto your toes and lower slowly. Use a stable support if balance is uncertain.' },
      { exerciseId: 'STR-092', sets: 2, reps: '8 each side', restSeconds: 45, instruction: 'Sit upright and rotate gently from your torso. Use a comfortable range; no load is required.' },
    ],
  },
  Intermediate: {
    id: 'intermediate-strength-balance', thumbnailExerciseId: 'STR-053', level: 'Intermediate', title: 'Strength & Balance',
    description: 'A balanced routine with controlled single-leg work and upper-body training.',
    guidance: 'Choose a load you can control through every repetition. Use support for single-leg movements if helpful.',
    estimatedMinutes: 0,
    exercises: [
      { exerciseId: 'STR-091', sets: 2, reps: '8 reps · left side', restSeconds: 75, instruction: 'Use the demonstration for setup. Keep balance supported as needed and move only through a comfortable range.' },
      { exerciseId: 'STR-104', sets: 2, reps: '8 reps · right side', restSeconds: 75, instruction: 'This is the right-side companion demonstration. Keep your balance supported as needed.' },
      { exerciseId: 'STR-053', sets: 3, reps: '8–10', restSeconds: 75, instruction: 'Press both dumbbells smoothly; keep shoulders comfortable and avoid bouncing at the bottom.' },
      { exerciseId: 'STR-115', sets: 2, reps: '8–10', restSeconds: 75, instruction: 'Press overhead with a steady trunk. Stop short of any uncomfortable range.' },
      { exerciseId: 'STR-045', sets: 2, reps: '10–12', restSeconds: 60, instruction: 'Hinge comfortably at your hips and open your arms with soft elbows.' },
      { exerciseId: 'STR-020', sets: 2, reps: '8–10 each arm', restSeconds: 60, instruction: 'Keep the working upper arm steady and lower the dumbbell slowly.' },
      { exerciseId: 'STR-087', sets: 2, reps: '8 each side', restSeconds: 45, instruction: 'Keep your hips steady and bend gently to each side without forcing the stretch.' },
    ],
  },
  Advanced: {
    id: 'advanced-strength-control', thumbnailExerciseId: 'STR-056', level: 'Advanced', title: 'Strength & Control',
    description: 'A longer full-body routine for members comfortable with the listed movements.',
    guidance: 'Advanced describes the routine length and movement mix, not a required weight. Keep repetitions controlled and extend rest as needed.',
    estimatedMinutes: 0,
    exercises: [
      { exerciseId: 'STR-091', sets: 3, reps: '8 reps · left side', restSeconds: 90, instruction: 'Use support if needed. Maintain a controlled range on the left-side movement.' },
      { exerciseId: 'STR-104', sets: 3, reps: '8 reps · right side', restSeconds: 90, instruction: 'Repeat on the right side, using support if needed and keeping the movement controlled.' },
      { exerciseId: 'STR-114', sets: 3, reps: '8–10', restSeconds: 90, instruction: 'Keep the dumbbells close together and press steadily through the full comfortable range.' },
      { exerciseId: 'STR-115', sets: 3, reps: '8–10', restSeconds: 90, instruction: 'Press overhead without arching your back; choose a load you can control.' },
      { exerciseId: 'STR-056', sets: 3, reps: '10–12', restSeconds: 60, instruction: 'Raise the dumbbells smoothly with soft elbows. Stop at a comfortable height.' },
      { exerciseId: 'STR-045', sets: 3, reps: '10–12', restSeconds: 60, instruction: 'Move through the reverse fly without momentum and return slowly.' },
      { exerciseId: 'STR-092', sets: 3, reps: '10 each side', restSeconds: 45, instruction: 'Rotate from your torso with control. Use a comfortable range; no load is required.' },
      { exerciseId: 'STR-001', sets: 3, reps: '10–12', restSeconds: 60, instruction: 'Stand tall and lift your shoulders smoothly without rolling them.' },
    ],
  },
};

for (const level of Object.keys(legacyBaselinePlans) as StrengthLevel[]) {
  const baseline = legacyBaselinePlans[level];
  baseline.estimatedMinutes = estimateMinutes(baseline.exercises);
  STRENGTH_WORKOUT_LIBRARY[level][0] = baseline;
}

/** Legacy level lookup deliberately returns the original three regression-baseline routines. */
export const STRENGTH_WORKOUT_PLANS: Record<StrengthLevel, StrengthWorkoutPlan> = {
  Beginner: STRENGTH_WORKOUT_LIBRARY.Beginner[0],
  Intermediate: STRENGTH_WORKOUT_LIBRARY.Intermediate[0],
  Advanced: STRENGTH_WORKOUT_LIBRARY.Advanced[0],
};

export function getStrengthWorkouts(level: StrengthLevel) {
  return STRENGTH_WORKOUT_LIBRARY[level];
}

export function getStrengthWorkoutPlan(level: StrengthLevel, workoutId?: string) {
  return workoutId ? STRENGTH_WORKOUT_LIBRARY[level].find(plan => plan.id === workoutId) ?? STRENGTH_WORKOUT_PLANS[level] : STRENGTH_WORKOUT_PLANS[level];
}

export function getWorkoutSetCount(plan: StrengthWorkoutPlan) {
  return plan.exercises.reduce((total, exercise) => total + exercise.sets, 0);
}

export function getWorkoutProgress(completedSets: number, totalSets: number) {
  if (totalSets <= 0) return 0;
  return Math.min(1, Math.max(0, completedSets / totalSets));
}

export function adjustRestDuration(currentSeconds: number, changeSeconds: number) {
  return Math.min(180, Math.max(15, currentSeconds + changeSeconds));
}

export const REST_DURATION_PRESETS = [15, 30, 45, 60, 90] as const;

export function isValidCustomRestDuration(seconds: number | string) {
  const value = Number(seconds);
  return Number.isInteger(value) && value >= 10 && value <= 180 && value % 5 === 0;
}

export function adjustCurrentRestRemaining(seconds: number, changeSeconds: number) {
  return Math.max(0, Math.min(180, seconds + changeSeconds));
}

export function getPlanRestDurations(exercises: readonly { restSeconds: number }[]) {
  return [...new Set(exercises.map(exercise => exercise.restSeconds))].sort((left, right) => left - right);
}

export type WorkoutEquipmentSummary = {
  required: string[];
  optional: string[];
  unspecifiedExerciseCount: number;
  noEquipmentRequired: boolean;
};

/** Aggregate only equipment explicitly named by the approved exercise data. */
export function getWorkoutEquipment<T extends { exerciseId: string; instruction: string }>(
  exercises: readonly T[],
  catalog: readonly { id: string; name: string }[],
): WorkoutEquipmentSummary {
  const required = new Set<string>();
  const optional = new Set<string>();
  let unspecifiedExerciseCount = 0;
  let allExplicitlyBodyweight = exercises.length > 0;

  for (const item of exercises) {
    const name = catalog.find(entry => entry.id === item.exerciseId)?.name ?? '';
    const source = `${name} ${item.instruction}`.toLowerCase();
    let identified = false;
    if (/dumbbells?/.test(source)) {
      required.add('Dumbbells');
      identified = true;
    }
    if (/stable support|use support|support as needed/.test(source)) {
      optional.add('Stable support');
      identified = true;
    }
    const explicitBodyweight = /no (?:load|equipment) (?:is )?required/.test(item.instruction.toLowerCase());
    if (explicitBodyweight) identified = true;
    else allExplicitlyBodyweight = false;
    if (!identified) unspecifiedExerciseCount += 1;
  }

  return {
    required: [...required],
    optional: [...optional],
    unspecifiedExerciseCount,
    noEquipmentRequired: allExplicitlyBodyweight,
  };
}

export function getStrengthRestPreview(
  plan: StrengthWorkoutPlan,
  exerciseIndex: number,
  upcomingSet: number,
  exerciseComplete: boolean,
  catalog: readonly { id: string; name: string }[],
) {
  const current = plan.exercises[exerciseIndex];
  if (!current) return null;
  if (!exerciseComplete) {
    return { kind: 'set' as const, exerciseId: current.exerciseId, exerciseName: catalog.find(entry => entry.id === current.exerciseId)?.name ?? 'Current exercise', setNumber: upcomingSet, totalSets: current.sets, sets: null, reps: null };
  }
  const next = plan.exercises[exerciseIndex + 1];
  if (!next) return { kind: 'cooldown' as const, exerciseId: null, exerciseName: 'Narrated cool-down', setNumber: null, totalSets: null, sets: null, reps: null };
  return { kind: 'exercise' as const, exerciseId: next.exerciseId, exerciseName: catalog.find(entry => entry.id === next.exerciseId)?.name ?? 'Next exercise', setNumber: null, totalSets: null, sets: next.sets, reps: next.reps };
}
