import type { StrengthExerciseId } from './strengthLibraryCatalog';

/** Small, uncropped stills extracted from approved Soulanova exercise videos. */
export const SOULSTRENGTH_WORKOUT_THUMBNAILS: Record<StrengthExerciseId, number> = {
  'STR-001': require('./assets/strength/workout-thumbnails/STR-001.jpg'),
  'STR-020': require('./assets/strength/workout-thumbnails/STR-020.jpg'),
  'STR-036': require('./assets/strength/workout-thumbnails/STR-036.jpg'),
  'STR-045': require('./assets/strength/workout-thumbnails/STR-045.jpg'),
  'STR-053': require('./assets/strength/workout-thumbnails/STR-053.jpg'),
  'STR-056': require('./assets/strength/workout-thumbnails/STR-056.jpg'),
  'STR-057': require('./assets/strength/workout-thumbnails/STR-057.jpg'),
  'STR-058': require('./assets/strength/workout-thumbnails/STR-058.jpg'),
  'STR-061': require('./assets/strength/workout-thumbnails/STR-061.jpg'),
  'STR-087': require('./assets/strength/workout-thumbnails/STR-087.jpg'),
  'STR-091': require('./assets/strength/workout-thumbnails/STR-091.jpg'),
  'STR-092': require('./assets/strength/workout-thumbnails/STR-092.jpg'),
  'STR-104': require('./assets/strength/workout-thumbnails/STR-104.jpg'),
  'STR-112': require('./assets/strength/workout-thumbnails/STR-112.jpg'),
  'STR-114': require('./assets/strength/workout-thumbnails/STR-114.jpg'),
  'STR-115': require('./assets/strength/workout-thumbnails/STR-115.jpg'),
  'STR-117': require('./assets/strength/workout-thumbnails/STR-117.jpg'),
};

export const SOULSTRENGTH_LEVEL_THUMBNAILS: Record<'beginner' | 'intermediate' | 'advanced', number> = {
  beginner: require('./assets/strength/workout-thumbnails/level-beginner.jpg'),
  intermediate: require('./assets/strength/workout-thumbnails/level-intermediate.jpg'),
  advanced: require('./assets/strength/workout-thumbnails/level-advanced.jpg'),
};
