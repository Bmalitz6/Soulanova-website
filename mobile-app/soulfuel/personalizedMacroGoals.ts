/**
 * Soulanova personalized macro estimate v1.
 *
 * Mifflin–St Jeor estimates resting energy expenditure (REE), not a prescribed
 * calorie target. Activity multipliers, goal adjustments and macro split are
 * explicit Soulanova heuristics. This module is separate from the gated DRI
 * recommendation engine and makes no external/provider calls.
 */

export const PERSONALIZED_MACRO_METHOD = 'soulanova-mifflin-macro-v1';
export const MIN_RECOMMENDED_CALORIES_KCAL = 1200;

export type EstimationSex = 'female_equation' | 'male_equation' | 'not_provided';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'high';
export type NutritionGoal = 'lose_weight' | 'maintain' | 'build_muscle' | 'custom';

export type PersonalizedGoalProfile = {
  unitSystem?: 'imperial' | 'metric';
  ageYears: number;
  estimationSex: EstimationSex;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: NutritionGoal;
  targetWeightKg?: number | null;
  lossDeficitPercent?: number;
  customCaloriesKcal?: number | null;
  requiresProfessionalGuidance?: boolean;
  methodologyVersion?: typeof PERSONALIZED_MACRO_METHOD;
  calculationSavedAt?: string;
  recommendedTargets?: MacroTargets;
};

export type MacroTargets = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
};

export type PersonalizedGoalResult =
  | { status: 'invalid' | 'needs_guidance'; message: string }
  | {
      status: 'ready';
      methodologyVersion: typeof PERSONALIZED_MACRO_METHOD;
      restingEnergyKcal: number;
      activityMultiplier: number;
      maintenanceCaloriesKcal: number;
      maintenanceRangeKcal: [number, number] | null;
      targets: MacroTargets;
      macroCaloriesKcal: number;
      calorieRoundingDifferenceKcal: number;
      calorieAdjustmentKcal: number;
      calorieAdjustmentDescription: string;
      proteinBasis: string;
      notes: string[];
    };

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
};

export function normalizeImperialMeasurements(input: { heightFeet: number; heightInches: number; weightLb: number; targetWeightLb?: number | null }) {
  const { heightFeet, heightInches, weightLb, targetWeightLb } = input;
  if (!Number.isInteger(heightFeet) || heightFeet < 3 || heightFeet > 7 || !Number.isFinite(heightInches) || heightInches < 0 || heightInches >= 12 || !isFinitePositive(weightLb)) return null;
  if (targetWeightLb != null && !isFinitePositive(targetWeightLb)) return null;
  return {
    heightCm: (heightFeet * 12 + heightInches) * 2.54,
    weightKg: weightLb / 2.2046226218,
    ...(targetWeightLb == null ? {} : { targetWeightKg: targetWeightLb / 2.2046226218 }),
  };
}

export function normalizeMetricMeasurements(input: { heightCm: number; weightKg: number; targetWeightKg?: number | null }) {
  const { heightCm, weightKg, targetWeightKg } = input;
  if (!isFinitePositive(heightCm) || !isFinitePositive(weightKg) || (targetWeightKg != null && !isFinitePositive(targetWeightKg))) return null;
  return { heightCm, weightKg, ...(targetWeightKg == null ? {} : { targetWeightKg }) };
}

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/** Mifflin–St Jeor REE kcal/day. “Not provided” is represented by both equations. */
export function estimateMifflinStJeorRestingEnergy(
  profile: Pick<PersonalizedGoalProfile, 'ageYears' | 'heightCm' | 'weightKg' | 'estimationSex'>,
): { selectedKcal: number; rangeKcal: [number, number] | null } {
  const common = 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.ageYears;
  const femaleEquation = common - 161;
  const maleEquation = common + 5;
  if (profile.estimationSex === 'female_equation') return { selectedKcal: femaleEquation, rangeKcal: null };
  if (profile.estimationSex === 'male_equation') return { selectedKcal: maleEquation, rangeKcal: null };
  return {
    selectedKcal: (femaleEquation + maleEquation) / 2,
    rangeKcal: [Math.min(femaleEquation, maleEquation), Math.max(femaleEquation, maleEquation)],
  };
}

function roundedMacroSplit(calories: number, proteinG: number): Pick<MacroTargets, 'protein' | 'carbs' | 'fat'> | null {
  if (!Number.isFinite(calories) || calories <= 0 || !Number.isFinite(proteinG) || proteinG < 0) return null;
  const protein = Math.round(proteinG);
  const remaining = calories - protein * 4;
  if (remaining <= 0) return null;
  // A transparent app-selected split for remaining energy: 55% carbohydrate, 45% fat.
  return {
    protein,
    carbs: Math.round((remaining * 0.55) / 4),
    fat: Math.round((remaining * 0.45) / 9),
  };
}

export function calculatePersonalizedMacroGoals(profile: PersonalizedGoalProfile): PersonalizedGoalResult {
  if (profile?.requiresProfessionalGuidance) {
    return { status: 'needs_guidance', message: 'Because you selected a pregnancy, breastfeeding, eating-disorder or medical nutrition concern, SoulFuel will not generate automated targets. Use manual goals with individualized professional guidance.' };
  }
  if (!profile || !Number.isInteger(profile.ageYears) || profile.ageYears < 19 || profile.ageYears > 78) {
    return { status: 'needs_guidance', message: 'Automated estimates are limited to adults ages 19–78. Use manual goals or seek individualized professional guidance.' };
  }
  if (!isFinitePositive(profile.heightCm) || profile.heightCm < 120 || profile.heightCm > 230 ||
      !isFinitePositive(profile.weightKg) || profile.weightKg < 35 || profile.weightKg > 300) {
    return { status: 'invalid', message: 'Enter a valid adult height and current weight.' };
  }
  if (!['female_equation', 'male_equation', 'not_provided'].includes(profile.estimationSex) ||
      !['lose_weight', 'maintain', 'build_muscle', 'custom'].includes(profile.goal)) {
    return { status: 'invalid', message: 'Choose a supported equation input and nutrition goal.' };
  }
  if (!ACTIVITY_MULTIPLIERS[profile.activityLevel]) return { status: 'invalid', message: 'Choose an activity level.' };
  if (profile.targetWeightKg != null && (!isFinitePositive(profile.targetWeightKg) || profile.targetWeightKg < 30 || profile.targetWeightKg > 300)) {
    return { status: 'invalid', message: 'Enter a valid optional target weight or leave it blank.' };
  }

  const resting = estimateMifflinStJeorRestingEnergy(profile);
  if (resting.selectedKcal <= 0 || (resting.rangeKcal && resting.rangeKcal[0] <= 0)) {
    return { status: 'needs_guidance', message: 'This profile is outside the calculator’s supported range. Use manual goals and ask a qualified professional for individualized guidance.' };
  }
  const activity = ACTIVITY_MULTIPLIERS[profile.activityLevel];
  const maintenanceExact = resting.selectedKcal * activity;
  const maintenance = Math.round(maintenanceExact);
  const maintenanceRange = resting.rangeKcal
    ? [Math.round(resting.rangeKcal[0] * activity), Math.round(resting.rangeKcal[1] * activity)] as [number, number]
    : null;

  let targetCalories: number;
  let adjustment: number;
  let adjustmentDescription: string;
  if (profile.goal === 'lose_weight') {
    const requestedDeficit = profile.lossDeficitPercent ?? 10;
    if (!Number.isFinite(requestedDeficit) || requestedDeficit < 5 || requestedDeficit > 20) {
      return { status: 'invalid', message: 'Choose a conservative weight-loss adjustment between 5% and 20%.' };
    }
    const deficit = Math.min(maintenance * requestedDeficit / 100, 500);
    targetCalories = Math.round(maintenance - deficit);
    adjustment = targetCalories - maintenance;
    adjustmentDescription = `${Math.round(Math.abs(adjustment))} kcal below estimated maintenance (requested ${requestedDeficit}%, capped at a 500 kcal deficit).`;
  } else if (profile.goal === 'build_muscle') {
    const surplus = Math.min(Math.round(maintenance * 0.05), 250);
    targetCalories = maintenance + surplus;
    adjustment = surplus;
    adjustmentDescription = `${surplus} kcal above estimated maintenance (a modest 5% surplus, capped at 250 kcal).`;
  } else if (profile.goal === 'custom') {
    if (!isFinitePositive(profile.customCaloriesKcal ?? NaN) || !Number.isInteger(profile.customCaloriesKcal) || (profile.customCaloriesKcal as number) > 50000) {
      return { status: 'invalid', message: 'Enter a whole-number custom calorie target below 50,000 kcal/day.' };
    }
    targetCalories = profile.customCaloriesKcal!;
    adjustment = targetCalories - maintenance;
    adjustmentDescription = `${Math.abs(adjustment)} kcal ${adjustment <= 0 ? 'below' : 'above'} estimated maintenance; this is your chosen target.`;
  } else {
    targetCalories = maintenance;
    adjustment = 0;
    adjustmentDescription = 'At estimated maintenance.';
  }

  if (targetCalories < MIN_RECOMMENDED_CALORIES_KCAL) {
    return {
      status: 'needs_guidance',
      message: `This estimate is below SoulFuel’s ${MIN_RECOMMENDED_CALORIES_KCAL} kcal/day app guardrail. That guardrail is not a clinical safety threshold; use manual goals only with individualized professional guidance.`,
    };
  }

  const proteinGPerKg = profile.goal === 'build_muscle' ? 1.6 : 1.2;
  const proteinG = profile.weightKg * proteinGPerKg;
  const split = roundedMacroSplit(targetCalories, proteinG);
  if (!split) return { status: 'needs_guidance', message: 'The selected calorie target does not leave enough energy for this protein estimate. Adjust the target or use professional guidance.' };
  const fiber = Math.round(targetCalories / 1000 * 14);
  const macroCalories = split.protein * 4 + split.carbs * 4 + split.fat * 9;
  const difference = macroCalories - targetCalories;
  const notes = [
    'The Mifflin–St Jeor equation was developed for adults ages 19–78; individual energy needs can differ.',
    'Activity multipliers, calorie adjustments, protein targets and the 55/45 carbohydrate/fat energy split are Soulanova starting estimates, not official or prescribed medical targets.',
    'Fiber is estimated at 14 g per 1,000 kcal. It is a separate recommendation and is not included in the 4/4/9 macro calorie total.',
    'Rounded macro grams can differ slightly from the calorie target. This is expected rounding, not a validation error.',
  ];
  if (profile.estimationSex === 'not_provided') notes.push('Because no sex-based equation was selected, the estimate uses the midpoint of both equation results and shows their range.');
  if (profile.targetWeightKg != null) notes.push('Your optional target weight is saved as context only; it does not create a promised rate or timeline.');
  return {
    status: 'ready',
    methodologyVersion: PERSONALIZED_MACRO_METHOD,
    restingEnergyKcal: Math.round(resting.selectedKcal),
    activityMultiplier: activity,
    maintenanceCaloriesKcal: maintenance,
    maintenanceRangeKcal: maintenanceRange,
    targets: { calories: targetCalories, ...split, fiber },
    macroCaloriesKcal: macroCalories,
    calorieRoundingDifferenceKcal: difference,
    calorieAdjustmentKcal: adjustment,
    calorieAdjustmentDescription: adjustmentDescription,
    proteinBasis: `${proteinGPerKg.toFixed(1)} g/kg current body weight (Soulanova starting estimate)`,
    notes,
  };
}

/** Convert a member-selected calorie target into editable adult starting values. */
export function calculateCalorieBasedGoals(calories: number): MacroTargets | null {
  if (!Number.isFinite(calories) || calories < MIN_RECOMMENDED_CALORIES_KCAL || calories > 50000) return null;

  // SoulFuel uses one split within adult Dietary Reference Intake ranges
  // (20% protein, 50% carbohydrate, 30% fat), plus 14 g fiber per 1,000 kcal.
  // https://www.nal.usda.gov/human-nutrition-and-food-safety/dri-calculator
  return {
    calories,
    protein: Math.round(calories * 0.20 / 4),
    carbs: Math.round(calories * 0.50 / 4),
    fat: Math.round(calories * 0.30 / 9),
    fiber: Math.round(calories * 14 / 1000),
  };
}

/** Recalculate carbohydrate/fat from an edited calorie target; retain protein grams. */
export function recalculateMacroGoals(calories: number, proteinGrams: number, fiberGrams?: number): MacroTargets | null {
  const split = roundedMacroSplit(calories, proteinGrams);
  if (!split) return null;
  return { calories: Math.round(calories), ...split, fiber: Number.isFinite(fiberGrams) && (fiberGrams as number) >= 0 ? Math.round(fiberGrams as number) : Math.round(calories / 1000 * 14) };
}

export function updateGoalsAfterCalorieEdit(
  current: Partial<Record<'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'water', number>>,
  calories: number,
  profile?: Pick<PersonalizedGoalProfile, 'weightKg' | 'goal'> | null,
) {
  const next = { ...current, calories: Math.round(calories) };
  const protein = current.protein ?? (profile ? Math.round(profile.weightKg * (profile.goal === 'build_muscle' ? 1.6 : 1.2)) : undefined);
  if (protein === undefined || calories <= 0) return next;
  const recalculated = recalculateMacroGoals(calories, protein, current.fiber);
  return recalculated ? { ...next, protein: recalculated.protein, carbs: recalculated.carbs, fat: recalculated.fat, fiber: recalculated.fiber } : next;
}

export function validatePersonalizedGoalTargets(targets: MacroTargets): { valid: boolean; differenceKcal: number } {
  const values = [targets.calories, targets.protein, targets.carbs, targets.fat, targets.fiber];
  if (values.some(value => !Number.isFinite(value) || value < 0) || targets.calories <= 0) return { valid: false, differenceKcal: Number.NaN };
  const differenceKcal = targets.protein * 4 + targets.carbs * 4 + targets.fat * 9 - targets.calories;
  // Integer gram rounding may differ by several kcal; do not reject harmless rounding.
  return { valid: Math.abs(differenceKcal) <= Math.max(15, targets.calories * 0.01), differenceKcal };
}
