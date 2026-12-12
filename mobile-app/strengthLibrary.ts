import { SOULSTRENGTH_CATALOG, type StrengthExerciseCatalogEntry } from './strengthLibraryCatalog';

export type StrengthExercise = StrengthExerciseCatalogEntry & { video: number };

// Static requires let Metro bundle only the reconciled, approved master set.
const APPROVED_VIDEO_ASSETS: Record<string, number> = {
  "STR-091": require("./assets/strength/strength_STR-091.mp4"),
  "STR-104": require("./assets/strength/strength_STR-104.mp4"),
  "STR-020": require("./assets/strength/strength_STR-020.mp4"),
  "STR-001": require("./assets/strength/strength_STR-001.mp4"),
  "STR-114": require("./assets/strength/Soulanova_Strength_IMG_4061_Dumbbell_Squeeze_Press_APPROVED.mp4"),
  "STR-058": require("./assets/strength/strength_STR-058.mp4"),
  "STR-053": require("./assets/strength/Soulanova_Strength_IMG_4059_Incline_Dumbbell_Press_APPROVED.mp4"),
  "STR-112": require("./assets/strength/Soulanova_Strength_IMG_4058_Incline_Dumbbell_Press_APPROVED.mp4"),
  "STR-056": require("./assets/strength/strength_STR-056.mp4"),
  "STR-045": require("./assets/strength/strength_STR-045.mp4"),
  "STR-061": require("./assets/strength/Soulanova_Strength_IMG_4048_Reverse_Shoulder_Press_APPROVED.mp4"),
  "STR-092": require("./assets/strength/strength_STR-092.mp4"),
  "STR-115": require("./assets/strength/Soulanova_Strength_IMG_4044_Shoulder_Press_APPROVED.mp4"),
  "STR-087": require("./assets/strength/strength_STR-087.mp4"),
  "STR-117": require("./assets/strength/strength_STR-117.mp4"),
  "STR-036": require("./assets/strength/strength_STR-036.mp4"),
  "STR-057": require("./assets/strength/strength_STR-057.mp4"),
};

export const SOULSTRENGTH_EXERCISES: StrengthExercise[] = SOULSTRENGTH_CATALOG.map(exercise => ({
  ...exercise,
  video: APPROVED_VIDEO_ASSETS[exercise.id],
}));
