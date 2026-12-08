export type FoodScoreInputs = {
  caloriesKcal100g: number | null;
  proteinG100g: number | null;
  carbohydrateG100g: number | null;
  sugarsG100g: number | null;
  fiberG100g: number | null;
  saturatedFatG100g: number | null;
  sodiumG100g: number | null;
  ingredients: string | null;
  novaGroup: number | null;
  /** USDA Foundation's documented basic-food record may qualify without a packaged ingredient list. */
  processingEvidence?: 'open-food-facts-reported-nova' | 'usda-foundation-basic-food';
};

export type FoodScoreResult =
  | { status: 'insufficient-data'; missing: string[] }
  | { status: 'scored'; score: number; band: 'Excellent' | 'Good' | 'Moderate' | 'Limited' | 'Poor'; components: { nutritionalBalance: number; ingredientsProcessing: number; wholeFoodFiber: number }; positive: string[]; neutral: string[]; negative: string[] };

const validNonnegative = (n: number | null) => n !== null && Number.isFinite(n) && n >= 0;

function trafficLightPoints(value: number, low: number, high: number, max: number): number {
  if (value <= low) return max;
  if (value <= high) return Math.round(max * 0.53);
  return 0;
}

export function calculateLabelFoodScore(servingGrams: number | null, values: {
  caloriesKcal: number | null; proteinG: number | null; totalSugarsG: number | null;
  dietaryFiberG: number | null; saturatedFatG: number | null; sodiumMg: number | null;
}): number | null {
  const {caloriesKcal, proteinG, totalSugarsG, dietaryFiberG, saturatedFatG, sodiumMg} = values;
  if (servingGrams === null || !Number.isFinite(servingGrams) || servingGrams <= 0 ||
      caloriesKcal === null || proteinG === null || totalSugarsG === null || dietaryFiberG === null ||
      saturatedFatG === null || sodiumMg === null || !Object.values(values).every(validNonnegative)) return null;
  const scale = 100 / servingGrams;
  const fiber = dietaryFiberG * scale;
  const points = trafficLightPoints(totalSugarsG * scale, 5, 22.5, 15)
    + trafficLightPoints(saturatedFatG * scale, 1.5, 5, 15)
    + trafficLightPoints(sodiumMg * scale * 0.0025, 0.3, 1.5, 15)
    + (caloriesKcal > 0 && proteinG * 400 / caloriesKcal >= 12 ? 15 : 0)
    + (fiber >= 6 ? 10 : fiber >= 3 ? 6 : 0);
  return Math.max(1, Math.round(points * 100 / 70));
}

export function calculateFoodScore(input: FoodScoreInputs): FoodScoreResult {
  const foundationEvidence = input.processingEvidence === 'usda-foundation-basic-food';
  const required: [keyof FoodScoreInputs, string][] = [
    ['caloriesKcal100g', 'Calories'], ['proteinG100g', 'Protein'], ['carbohydrateG100g', 'Carbohydrates'],
    ['sugarsG100g', 'Sugar'], ['fiberG100g', 'Fiber'], ['saturatedFatG100g', 'Saturated fat'],
    ['sodiumG100g', 'Sodium'], ['ingredients', 'Ingredients'], ['novaGroup', 'Processing classification'],
  ];
  const missing = required.filter(([key]) => {
    const value = input[key];
    if (key === 'ingredients') return !foundationEvidence && (typeof value !== 'string' || value.trim().length === 0);
    if (key === 'novaGroup') return !Number.isInteger(value) || Number(value) < 1 || Number(value) > 4;
    return !validNonnegative(value as number | null);
  }).map(([, label]) => label);
  if (missing.length) return { status: 'insufficient-data', missing };

  const sugar = input.sugarsG100g!;
  const satFat = input.saturatedFatG100g!;
  const salt = input.sodiumG100g! * 2.5;
  const proteinEnergyShare = input.caloriesKcal100g! > 0
    ? (input.proteinG100g! * 4 / input.caloriesKcal100g!) * 100
    : 0;
  const nutritionSugar = trafficLightPoints(sugar, 5, 22.5, 15);
  const nutritionSaturatedFat = trafficLightPoints(satFat, 1.5, 5, 15);
  const nutritionSodium = trafficLightPoints(salt, 0.3, 1.5, 15);
  const nutritionProtein = proteinEnergyShare >= 12 ? 15 : 0;
  const nutritionalBalance = nutritionSugar + nutritionSaturatedFat + nutritionSodium + nutritionProtein;
  const nova = input.novaGroup!;
  const ingredientsProcessing = ({ 1: 25, 2: 18, 3: 9, 4: 0 } as const)[nova as 1 | 2 | 3 | 4];
  const wholeFoodFiber = (input.fiberG100g! >= 6 ? 10 : input.fiberG100g! >= 3 ? 6 : 0) + (nova === 1 ? 5 : nova === 2 ? 2 : 0);
  const score = Math.min(100, Math.max(1, nutritionalBalance + ingredientsProcessing + wholeFoodFiber));
  const band = score >= 80 ? 'Excellent' : score >= 60 ? 'Good' : score >= 40 ? 'Moderate' : score >= 20 ? 'Limited' : 'Poor';
  const positive: string[] = [];
  const neutral: string[] = [];
  const negative: string[] = [];
  if (sugar <= 5) positive.push('Sugar is in the low band per 100 g'); else if (sugar <= 22.5) neutral.push('Sugar is in the medium band per 100 g'); else negative.push('Sugar is in the high band per 100 g');
  if (satFat <= 1.5) positive.push('Saturated fat is in the low band per 100 g'); else if (satFat <= 5) neutral.push('Saturated fat is in the medium band per 100 g'); else negative.push('Saturated fat is in the high band per 100 g');
  if (salt <= 0.3) positive.push('Salt equivalent is in the low band per 100 g'); else if (salt <= 1.5) neutral.push('Salt equivalent is in the medium band per 100 g'); else negative.push('Salt equivalent is in the high band per 100 g');
  if (proteinEnergyShare >= 12) positive.push('Meets the EU “source of protein” energy threshold'); else neutral.push('Protein is below the EU source-of-protein threshold');
  if (input.fiberG100g! >= 6) positive.push('Meets the EU “high fibre” threshold per 100 g');
  else if (input.fiberG100g! >= 3) positive.push('Meets the EU “source of fibre” threshold per 100 g');
  else neutral.push('Fiber is below the EU source-of-fibre threshold');
  if (foundationEvidence) positive.push('USDA Foundation Foods identifies an eligible basic-food record; a packaged ingredient list is not required');
  else if (nova >= 3) negative.push(`Open Food Facts lists NOVA group ${nova}`);
  else positive.push(`Open Food Facts lists NOVA group ${nova}`);
  neutral.push('Calories and carbohydrates are displayed but do not directly add or subtract points');
  neutral.push(foundationEvidence
    ? 'Processing points use USDA Foundation Foods basic-food evidence, not an official NOVA classification'
    : 'Ingredient list is displayed; ingredient/processing points use the reported NOVA classification only');
  return { status: 'scored', score, band, components: { nutritionalBalance, ingredientsProcessing, wholeFoodFiber }, positive, neutral, negative };
}

export const FOOD_SCORE_METHOD = 'Provisional Soulanova heuristic. UK front-of-pack per-100 g sugar/saturates/salt bands inform 45 nutrition points; the EU protein claim threshold informs up to 15 points, and EU fibre thresholds inform up to 10 points. Reported Open Food Facts NOVA data informs processing points for packaged foods; a small explicit USDA Foundation basic-food allowlist may use that source class instead, with the basis disclosed. Not official Nutri-Score, medical advice, or clinically validated.';
export const FOOD_SCORE_METHOD_ID = 'soulanova-provisional-v1';
