export const MEAL_SCAN_MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MEAL_SCAN_MAX_LINES = 6;
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const nutrientKeys = ['caloriesKcal', 'proteinG', 'carbohydratesG', 'fatG', 'fiberG'] as const;
const estimateKeys = ['calories', 'protein', 'carbs', 'fat', 'fiber'] as const;
const base64Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
type Confidence = 'low' | 'medium' | 'high';
type UncertainConfidence = 'low' | 'medium';

export type MealRecognitionInput = {
  requestId: string;
  imageMimeType: string;
  imageBase64: string;
  processingConsent: boolean;
};

export type MealNutritionProvenance = {
  status: 'usda_matched' | 'unavailable';
  matchOutcome?: 'matched' | 'no_candidates' | 'ambiguous' | 'category_rejected' | 'lookup_unavailable';
  recordMatch?: 'unique_category_label' | 'member_selected_search' | null;
  portionStatus?: 'visual_estimate' | null;
  reviewRequired?: true;
  source: 'USDA FoodData Central' | null;
  foodId: string | null;
  recordName: string | null;
  dataType: 'Foundation' | 'SR Legacy' | 'Survey (FNDDS)' | null;
  basis: 'per_100g' | null;
  estimatedPortionGrams: number;
  nutrientsPer100g: Record<typeof nutrientKeys[number], number | null> | null;
};

export type MealEstimate = {
  name: string;
  portion: string;
  estimatedGrams: number;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  confidence: Confidence;
  uncertainty: string | null;
  nutrition: MealNutritionProvenance;
};

export type UncertainMealFood = { description: string; uncertainty: string; confidence: UncertainConfidence };
export type UncertainMealReview = UncertainMealFood & { id: string; editedDescription: string };
export type MealScanAllowance = { dailyLimit: number; remaining: number; resetsAtUtc: string };
export type MealRecognitionResult = {
  status: 'estimated' | 'uncertain';
  foods: MealEstimate[];
  uncertainFoods: UncertainMealFood[];
  disclaimer: string;
  scanAllowance?: MealScanAllowance;
};

export type PhotoMealCategory = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
export type PhotoMealDraftContext = { requestId: string; memberId: string; day: string; meal: PhotoMealCategory };

/** Keep the member's final meal-category choice bound to the persistent photo draft. */
export function withPhotoMealCategory(draft: PhotoMealDraftContext | null, meal: PhotoMealCategory): PhotoMealDraftContext | null {
  return draft ? { ...draft, meal } : null;
}

/** Validate the actual encoded image signature against picker MIME metadata. */
export function mealImageSignatureMatches(imageMimeType: string, imageBase64: string): boolean {
  if (!imageTypes.has(imageMimeType) || typeof imageBase64 !== 'string') return false;
  const encoded = imageBase64.replace(/^data:image\/(?:jpeg|png|webp);base64,/i, '');
  const header: number[] = [];
  let accumulator = 0;
  let bits = 0;
  for (const character of encoded) {
    if (character === '=') break;
    const value = base64Alphabet.indexOf(character);
    if (value < 0) return false;
    accumulator = (accumulator << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      header.push((accumulator >> bits) & 0xff);
      accumulator &= (1 << bits) - 1;
      if (header.length >= 12) break;
    }
  }
  if (imageMimeType === 'image/jpeg') return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  if (imageMimeType === 'image/png') return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => header[index] === byte);
  return header.length >= 12 && String.fromCharCode(...header.slice(0, 4)) === 'RIFF' && String.fromCharCode(...header.slice(8, 12)) === 'WEBP';
}

export function validateMealRecognitionInput(value: unknown): MealRecognitionInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  if (Object.keys(item).some(key => !['requestId', 'imageMimeType', 'imageBase64', 'processingConsent'].includes(key))) return null;
  if (item.processingConsent !== true || typeof item.requestId !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(item.requestId)) return null;
  if (typeof item.imageMimeType !== 'string' || !imageTypes.has(item.imageMimeType)) return null;
  if (typeof item.imageBase64 !== 'string' || item.imageBase64.length < 64 || item.imageBase64.length > Math.ceil(MEAL_SCAN_MAX_IMAGE_BYTES * 4 / 3) + 8) return null;
  const base64 = item.imageBase64.replace(/^data:image\/(?:jpeg|png|webp);base64,/i, '');
  if (base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return null;
  const bytes = Math.floor(base64.length * 3 / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  if (bytes < 32 || bytes > MEAL_SCAN_MAX_IMAGE_BYTES) return null;
  if (!mealImageSignatureMatches(item.imageMimeType, base64)) return null;
  return { requestId: item.requestId, imageMimeType: item.imageMimeType, imageBase64: base64, processingConsent: true };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
function boundedNullableNumber(value: unknown, max = 3000): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max);
}

const foodCategoryText = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const sauceCategory = /\b(sauce|dressing|gravy|marinade|ketchup|mustard|dip|condiment|relish|syrup|barbecue|bbq)\b/;
const compoundFoodPhrase = /\b(with|topped with|covered in|served with|and)\b/;
const compositeDishRecord = /\b(pie|stew|casserole|sandwich|burger|meatloaf|meat loaf|soup|salad|pot pie|empanada|dumpling)\b/;

export const COOKED_STEAK_CUTS = [
  { id: 'top_sirloin', label: 'Top sirloin', search: 'Beef top sirloin steak', aliases: /\b(top sirloin|sirloin)\b/ },
  { id: 'ribeye', label: 'Ribeye', search: 'Beef rib eye steak', aliases: /\b(rib eye|ribeye)\b/ },
  { id: 'new_york_strip', label: 'New York strip', search: 'Beef New York strip steak', aliases: /\b(new york strip|strip loin|strip steak)\b/ },
  { id: 'tenderloin', label: 'Tenderloin / filet', search: 'Beef tenderloin steak', aliases: /\b(tenderloin|filet|fillet)\b/ },
  { id: 'flank', label: 'Flank', search: 'Beef flank steak', aliases: /\bflank\b/ },
  { id: 'skirt', label: 'Skirt', search: 'Beef skirt steak', aliases: /\bskirt\b/ },
  { id: 'round', label: 'Round', search: 'Beef round steak', aliases: /\bround\b/ },
] as const;
export type CookedSteakCutId = typeof COOKED_STEAK_CUTS[number]['id'];

export const COOKED_STEAK_PREPARATIONS = [
  { id: 'grilled', label: 'Grilled', search: 'grilled', aliases: /\bgrilled\b/ },
  { id: 'broiled', label: 'Broiled', search: 'broiled', aliases: /\bbroiled\b/ },
  { id: 'pan_fried', label: 'Pan-fried', search: 'pan fried', aliases: /\bpan fried\b/ },
  { id: 'roasted', label: 'Roasted', search: 'roasted', aliases: /\broasted\b/ },
] as const;
export type CookedSteakPreparationId = typeof COOKED_STEAK_PREPARATIONS[number]['id'];

export function cookedSteakCut(id: CookedSteakCutId) {
  return COOKED_STEAK_CUTS.find(cut => cut.id === id)!;
}

export function cookedSteakPreparation(id: CookedSteakPreparationId) {
  return COOKED_STEAK_PREPARATIONS.find(preparation => preparation.id === id)!;
}

export function cookedSteakSearchQuery(cutId: CookedSteakCutId, preparationId: CookedSteakPreparationId): string {
  return `${cookedSteakCut(cutId).search} cooked ${cookedSteakPreparation(preparationId).search}`;
}

/** A member-selected cut narrows USDA search; reject raw, composite and title-collision records. */
export function isCookedSteakRecordForCut(id: CookedSteakCutId, preparationId: CookedSteakPreparationId, recordLabel: string): boolean {
  const record = foodCategoryText(recordLabel);
  if (!record || !/\b(beef|steak)\b/.test(record)) return false;
  if (sauceCategory.test(record) || compositeDishRecord.test(record) || /\b(steak fries|swiss steak|salisbury steak|steak pie)\b/.test(record)) return false;
  if (!/\bcooked\b/.test(record) || !cookedSteakPreparation(preparationId).aliases.test(record)) return false;
  if (/\b(raw|uncooked)\b/.test(record)) return false;
  return cookedSteakCut(id).aliases.test(record);
}

/** Fail closed when a USDA row belongs to a different broad food category. */
export function foodNutritionCategoryMatches(foodLabel: string, recordLabel: string): boolean {
  const food = foodCategoryText(foodLabel);
  const record = foodCategoryText(recordLabel);
  if (!food || !record) return false;
  const wantsSauce = sauceCategory.test(food);
  if (!wantsSauce && sauceCategory.test(record)) return false;
  // A single-ingredient photo label must not inherit nutrition from a mixed dish.
  if (!compoundFoodPhrase.test(food) && compositeDishRecord.test(record)) return false;
  // A compound plate description must be split into separately identified items
  // before any single-food record can be attached to it.
  if (compoundFoodPhrase.test(food)) return false;
  if (/\b(steak|beef)\b/.test(food)) return /\b(steak|beef)\b/.test(record) && !sauceCategory.test(record) && !/\b(steak fries|swiss steak|salisbury steak)\b/.test(record);
  if (/\b(potato|potatoes)\b/.test(food)) return /\bpotato(?:es)?\b/.test(record) && !sauceCategory.test(record);
  if (/\b(squash|zucchini|courgette)\b/.test(food)) return /\b(squash|zucchini|courgette)\b/.test(record) && !sauceCategory.test(record);
  return true;
}

function unavailableNutrition(estimatedPortionGrams: number): MealNutritionProvenance {
  return { status: 'unavailable', source: null, foodId: null, recordName: null, dataType: null,
    basis: null, estimatedPortionGrams, nutrientsPer100g: null };
}

export function unmatchedMealNutritionMessage(outcome: MealNutritionProvenance['matchOutcome']): string {
  if (outcome === 'ambiguous') return 'A few USDA foods could fit. Choose the closest match to add nutrition.';
  if (outcome === 'category_rejected') return 'The suggested record did not match this food. Choose a closer match.';
  if (outcome === 'lookup_unavailable') return 'Nutrition lookup is temporarily unavailable. You can review it later.';
  if (outcome === 'no_candidates') return 'No suitable USDA record was found. Search for a match or enter label nutrition.';
  return 'No reliable food record was matched. Search and select the record that best describes this food; until then its nutrients stay out of the meal totals.';
}

function validateNutrition(value: unknown, expectedGrams: number): MealNutritionProvenance | null {
  if (!isObject(value) || !['usda_matched', 'unavailable'].includes(String(value.status))) return null;
  const matchOutcomes = ['matched', 'no_candidates', 'ambiguous', 'category_rejected', 'lookup_unavailable'];
  if (value.matchOutcome !== undefined && !matchOutcomes.includes(String(value.matchOutcome))) return null;
  if (value.estimatedPortionGrams !== expectedGrams) return null;
  if (value.status === 'usda_matched') {
    const per100g = value.nutrientsPer100g;
    if (value.recordMatch !== 'unique_category_label' || value.portionStatus !== 'visual_estimate' || value.reviewRequired !== true ||
        value.source !== 'USDA FoodData Central' || typeof value.foodId !== 'string' || !/^\d+$/.test(value.foodId) ||
        typeof value.recordName !== 'string' || !value.recordName.trim() ||
        !['Foundation', 'SR Legacy', 'Survey (FNDDS)'].includes(String(value.dataType)) || value.basis !== 'per_100g' ||
        (value.matchOutcome !== undefined && value.matchOutcome !== 'matched') ||
        !isObject(per100g) || nutrientKeys.some(key => !boundedNullableNumber(per100g[key]))) return null;
  } else if (value.source !== null || value.foodId !== null || value.recordName !== null || value.dataType !== null ||
      value.basis !== null || (value.nutrientsPer100g !== null && value.nutrientsPer100g !== undefined)) return null;
  const normalized: MealNutritionProvenance = {
    status: value.status as MealNutritionProvenance['status'],
    source: value.source as MealNutritionProvenance['source'], foodId: value.foodId as string | null,
    recordName: value.recordName as string | null, dataType: value.dataType as MealNutritionProvenance['dataType'],
    basis: value.basis as MealNutritionProvenance['basis'], estimatedPortionGrams: expectedGrams,
    ...(value.matchOutcome ? { matchOutcome: value.matchOutcome as MealNutritionProvenance['matchOutcome'] } : {}),
    nutrientsPer100g: null,
  };
  if (value.status === 'usda_matched') {
    normalized.recordMatch = 'unique_category_label'; normalized.portionStatus = 'visual_estimate'; normalized.reviewRequired = true;
    const basis = value.nutrientsPer100g as Record<string, number | null>;
    normalized.nutrientsPer100g = {
      caloriesKcal: basis.caloriesKcal as number | null, proteinG: basis.proteinG as number | null,
      carbohydratesG: basis.carbohydratesG as number | null, fatG: basis.fatG as number | null, fiberG: basis.fiberG as number | null,
    };
  }
  return normalized;
}

export function validateMealRecognitionResponse(value: unknown): MealRecognitionResult | null {
  if (!isObject(value) || !['estimated', 'uncertain'].includes(String(value.status)) || !Array.isArray(value.foods) ||
      value.foods.length > MEAL_SCAN_MAX_LINES || !Array.isArray(value.uncertainFoods) || value.uncertainFoods.length > MEAL_SCAN_MAX_LINES ||
      typeof value.disclaimer !== 'string' || !value.disclaimer.trim()) return null;
  if ((value.status === 'estimated' && value.foods.length < 1) || (value.status === 'uncertain' && value.foods.length !== 0)) return null;
  const foods: MealEstimate[] = [];
  for (const row of value.foods) {
    if (!isObject(row)) return null;
    const name = typeof row.name === 'string' ? row.name.trim().slice(0, 80) : '';
    const portion = typeof row.portion === 'string' ? row.portion.trim().slice(0, 80) : '';
    if (!name || !portion || (row.uncertainty !== null && (typeof row.uncertainty !== 'string' || !row.uncertainty.trim())) ||
        typeof row.estimatedGrams !== 'number' || !Number.isFinite(row.estimatedGrams) || row.estimatedGrams < 1 || row.estimatedGrams > 2000 ||
        !['low', 'medium', 'high'].includes(String(row.confidence)) || estimateKeys.some(key => !boundedNullableNumber(row[key]))) return null;
    const estimatedGrams = Math.round(row.estimatedGrams);
    let nutrition = validateNutrition(row.nutrition, estimatedGrams);
    if (!nutrition) return null;
    const categoryMismatch = nutrition.status === 'usda_matched' && !foodNutritionCategoryMatches(name, nutrition.recordName || '');
    if (categoryMismatch) nutrition = { ...unavailableNutrition(estimatedGrams), matchOutcome: 'category_rejected' };
    if (!categoryMismatch && nutrition.status === 'unavailable' && estimateKeys.some(key => row[key] !== null)) return null;
    // When USDA is the declared source, derive every reported value from its
    // per-100-g basis and the reviewed portion. This prevents stale or wrongly
    // scaled model totals from overriding the provenance attached to the row.
    // A backend null remains null, and a null USDA nutrient is never filled in.
    const reportedNutrition = nutrition.status === 'usda_matched' && !categoryMismatch
      ? scaleUsdaNutrition(nutrition, estimatedGrams)
      : null;
    foods.push({ name, portion, estimatedGrams,
      calories: categoryMismatch ? null : reportedNutrition ? (row.calories === null ? null : reportedNutrition.calories) : round(row.calories as number | null),
      protein: categoryMismatch ? null : reportedNutrition ? (row.protein === null ? null : reportedNutrition.protein) : round(row.protein as number | null),
      carbs: categoryMismatch ? null : reportedNutrition ? (row.carbs === null ? null : reportedNutrition.carbs) : round(row.carbs as number | null),
      fat: categoryMismatch ? null : reportedNutrition ? (row.fat === null ? null : reportedNutrition.fat) : round(row.fat as number | null),
      fiber: categoryMismatch ? null : reportedNutrition ? (row.fiber === null ? null : reportedNutrition.fiber) : round(row.fiber as number | null),
      confidence: row.confidence as Confidence, uncertainty: categoryMismatch
        ? 'The suggested nutrition record does not match this food category. Choose a matching record or leave nutrition unavailable.'
        : typeof row.uncertainty === 'string' ? row.uncertainty.trim().slice(0, 240) : null, nutrition });
  }
  const uncertainFoods: UncertainMealFood[] = [];
  for (const row of value.uncertainFoods) {
    if (!isObject(row) || typeof row.description !== 'string' || !row.description.trim() || typeof row.uncertainty !== 'string' || !row.uncertainty.trim() ||
        !['low', 'medium'].includes(String(row.confidence))) return null;
    uncertainFoods.push({ description: row.description.trim().slice(0, 120), uncertainty: row.uncertainty.trim().slice(0, 240), confidence: row.confidence as UncertainConfidence });
  }
  const scanAllowance = value.scanAllowance === undefined ? undefined : validateMealScanAllowance(value.scanAllowance);
  if (value.scanAllowance !== undefined && !scanAllowance) return null;
  return { status: value.status as MealRecognitionResult['status'], foods, uncertainFoods, disclaimer: value.disclaimer.trim().slice(0, 500), ...(scanAllowance ? { scanAllowance } : {}) };
}

/** Parse only server-reported allowance data; the client never estimates quota or reset time. */
export function validateMealScanAllowance(value: unknown): MealScanAllowance | null {
  if (!isObject(value) || Object.keys(value).sort().join(',') !== 'dailyLimit,remaining,resetsAtUtc' ||
      !Number.isSafeInteger(value.dailyLimit) || (value.dailyLimit as number) < 1 ||
      !Number.isSafeInteger(value.remaining) || (value.remaining as number) < 0 || (value.remaining as number) > (value.dailyLimit as number) ||
      typeof value.resetsAtUtc !== 'string' || !/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(value.resetsAtUtc) ||
      !Number.isFinite(Date.parse(value.resetsAtUtc)) || new Date(value.resetsAtUtc).toISOString() !== value.resetsAtUtc) return null;
  return { dailyLimit: value.dailyLimit as number, remaining: value.remaining as number, resetsAtUtc: value.resetsAtUtc };
}

export function formatMealScanResetUtc(resetsAtUtc: string): string {
  const reset = new Date(resetsAtUtc);
  if (!Number.isFinite(reset.getTime()) || !/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(resetsAtUtc)) return 'midnight UTC';
  const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(reset);
  return `midnight UTC on ${day}`;
}

export function createUncertainMealReviewRows(foods: readonly UncertainMealFood[], requestId: string): UncertainMealReview[] {
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId) || foods.length > MEAL_SCAN_MAX_LINES) throw new Error('Invalid uncertain meal review.');
  return foods.map((food, index) => ({ ...food, id: `${requestId}-uncertain-${index}`, editedDescription: food.description }));
}

export function editUncertainMealReview(rows: readonly UncertainMealReview[], id: string, editedDescription: string): UncertainMealReview[] {
  const normalized = editedDescription.slice(0, 120);
  return rows.map(row => row.id === id ? { ...row, editedDescription: normalized } : row);
}

export type MealRecognitionFailureCategory = 'not_configured' | 'unauthenticated' | 'entitlement_required' | 'daily_limit' | 'budget_limit' | 'duplicate' | 'consent_required' | 'invalid_image' | 'service_unavailable' | 'network_error' | 'provider_error';
export function mealRecognitionFailureCategory(status: unknown, transportName?: string): MealRecognitionFailureCategory {
  if (transportName === 'FunctionsFetchError') return 'network_error';
  if (status === 'not_configured') return 'not_configured';
  if (status === 'unauthenticated') return 'unauthenticated';
  if (status === 'entitlement_required') return 'entitlement_required';
  if (status === 'daily_photo_limit') return 'daily_limit';
  if (status === 'daily_budget_limit') return 'budget_limit';
  if (status === 'request_already_used') return 'duplicate';
  if (status === 'invalid_request_or_missing_processing_consent' || status === 'invalid_request') return 'invalid_image';
  if (status === 'access_unavailable' || status === 'limiter_unavailable' || status === 'forbidden') return 'service_unavailable';
  return 'provider_error';
}

export type MemberEnteredMealNutrients = { calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null };
export type MealReview = { id: string; estimate: MealEstimate; name: string; grams: number; identityEdited?: boolean; memberEnteredNutrition?: MemberEnteredMealNutrients; memberEnteredBasisGrams?: number };

export function createUnmatchedMealReviewRow(name: string, grams: number, id: string, sourceDescription = 'member-added ingredient'): MealReview {
  const label = name.trim().slice(0, 80);
  if (!label || !id || !Number.isFinite(grams) || grams < 1 || grams > 2000) throw new Error('Enter a food and portion from 1 to 2,000 g.');
  const estimate: MealEstimate = {
    name: label, portion: `${Math.round(grams)} g`, estimatedGrams: grams,
    calories: null, protein: null, carbs: null, fat: null, fiber: null,
    confidence: 'medium', uncertainty: `Member-added ingredient from ${sourceDescription}; nutrition requires a verified match.`,
    nutrition: unavailableNutrition(grams),
  };
  return { id, estimate, name: label, grams };
}

export function createMemberEnteredMealReviewRow(name: string, grams: number, id: string, nutrition: MemberEnteredMealNutrients): MealReview {
  if (Object.values(nutrition).some(value => value !== null && (!Number.isFinite(value) || value < 0 || value > 10000))) throw new Error('Nutrition values must be non-negative finite amounts.');
  const row = createUnmatchedMealReviewRow(name, grams, id, 'member-entered nutrition label');
  return { ...row, memberEnteredNutrition: nutrition, memberEnteredBasisGrams: grams };
}

export function parseMemberEnteredPortionGrams(value: string): number | null {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(g|grams?|oz|ounces?)$/i);
  if (!match) return null;
  const amount = Number(match[1]);
  const grams = /^(oz|ounces?)$/i.test(match[2]) ? amount * 28.349523125 : amount;
  return Number.isFinite(grams) && grams >= 1 && grams <= 2000 ? grams : null;
}

/** Visual starting estimates only; values remain editable and carry no nutrition. */
export function suggestCompositeMealComponents(description: string): { name: string; grams: number }[] | null {
  const normalized = foodCategoryText(description);
  if (/\b(baked )?potato(?:es)?\b/.test(normalized) && /\bbutter\b/.test(normalized)) {
    return [{ name: 'Baked potato', grams: 227 }, { name: 'Butter', grams: 14 }];
  }
  return null;
}

/** Create unresolved member-entered components without assigning nutrition or USDA provenance. */
export function createUnmatchedMealComponentReviews(components: readonly { name: string; grams: number }[], requestId: string, sourceDescription = 'a mixed photo item'): MealReview[] {
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId) || components.length < 2 || components.length > MEAL_SCAN_MAX_LINES ||
      components.some(item => !item.name.trim() || !Number.isFinite(item.grams) || item.grams < 1 || item.grams > 2000)) {
    throw new Error('Enter at least two named components with portions from 1 to 2,000 g.');
  }
  return components.map((item, index) => {
    const name = item.name.trim().slice(0, 80);
    const grams = item.grams;
    const estimate: MealEstimate = {
      name, portion: `${Math.round(grams)} g`, estimatedGrams: grams,
      calories: null, protein: null, carbs: null, fat: null, fiber: null,
      confidence: 'medium', uncertainty: `Member split from “${sourceDescription.trim().slice(0, 120)}”; component and portion require USDA review.`,
      nutrition: { status: 'unavailable', source: null, foodId: null, recordName: null, dataType: null,
        basis: null, estimatedPortionGrams: grams, nutrientsPer100g: null },
    };
    return { id: `${requestId}-component-${index}`, estimate, name, grams, identityEdited: false };
  });
}

/**
 * Convert only the USDA record the member explicitly chose into meal-review
 * provenance. Search results are suggestions; this function never chooses a
 * candidate by name or ranking. Branded records are excluded because the food
 * label and portion cannot be safely equated to the visual identification.
 */
export function memberSelectedUsdaNutrition(candidate: unknown, portionGrams: number): MealNutritionProvenance | null {
  if (!isObject(candidate) || candidate.provider !== 'USDA FoodData Central' ||
      !Number.isFinite(portionGrams) || portionGrams < 1 || portionGrams > 2000) return null;
  const foodId = candidate.providerRecordId;
  const recordName = typeof candidate.name === 'string' ? candidate.name.trim() : '';
  const dataType = candidate.fdcDataType;
  if (typeof foodId !== 'string' || !/^\d+$/.test(foodId) || !recordName ||
      !['Foundation', 'SR Legacy', 'Survey (FNDDS)'].includes(String(dataType))) return null;
  const per100g = candidate.per100g;
  if (!isObject(per100g)) return null;
  const values = {
    caloriesKcal: per100g.caloriesKcal,
    proteinG: per100g.proteinG,
    carbohydratesG: per100g.carbohydratesG,
    fatG: per100g.fatG,
    fiberG: per100g.fiberG,
  };
  if (nutrientKeys.some(key => !boundedNullableNumber(values[key]))) return null;
  if (Object.values(values).every(value => value === null)) return null;
  return {
    status: 'usda_matched', recordMatch: 'member_selected_search', portionStatus: 'visual_estimate', reviewRequired: true,
    source: 'USDA FoodData Central', foodId, recordName,
    dataType: dataType as MealNutritionProvenance['dataType'], basis: 'per_100g',
    estimatedPortionGrams: Math.round(portionGrams), nutrientsPer100g: values as Record<typeof nutrientKeys[number], number | null>,
  };
}

export function applyMemberSelectedUsdaMatch(estimate: MealEstimate, candidate: unknown, portionGrams: number): MealEstimate | null {
  if (!isObject(candidate) || typeof candidate.name !== 'string' || !foodNutritionCategoryMatches(estimate.name, candidate.name)) return null;
  if (!isObject(candidate.per100g)) return null;
  const nutrition = memberSelectedUsdaNutrition(candidate, portionGrams);
  return nutrition ? { ...estimate, nutrition } : null;
}

export function scaleUsdaNutrition(nutrition: MealNutritionProvenance, grams: number) {
  if (!Number.isFinite(grams) || grams < 1 || grams > 2000) throw new Error('Enter a portion from 1 to 2,000 grams.');
  if (nutrition.status !== 'usda_matched' || !nutrition.nutrientsPer100g) return { calories: null, protein: null, carbs: null, fat: null, fiber: null };
  const scale = (value: number | null) => value === null ? null : round(value * grams / 100);
  const basis = nutrition.nutrientsPer100g;
  return { calories: scale(basis.caloriesKcal), protein: scale(basis.proteinG), carbs: scale(basis.carbohydratesG), fat: scale(basis.fatG), fiber: scale(basis.fiberG) };
}

type MatchablePhotoDiaryEntry = {
  id: string; name: string; source?: string; nutritionStatus?: string; providerRecordId?: string | null;
  calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber?: number | null;
  sourceAttribution?: string | null; nutritionSource?: string | null; nutritionBasis?: string | null;
  nutritionDataType?: string | null; nutritionRecordName?: string | null; nutritionBasisValues?: Record<string, number | null> | null;
  syncStatus?: string; [key: string]: unknown;
};

/** Replace nutrition on one previously saved, incomplete AI-photo entry only. */
export function applyMemberSelectedUsdaMatchToDiaryEntry<T extends MatchablePhotoDiaryEntry>(entry: T, candidate: unknown, portionGrams: number): T | null {
  if (entry.source !== 'AI photo estimate' || entry.nutritionStatus !== 'incomplete' || entry.providerRecordId) return null;
  if (!isObject(candidate) || typeof candidate.name !== 'string' || !foodNutritionCategoryMatches(entry.name, candidate.name)) return null;
  if (!isObject(candidate.per100g)) return null;
  const nutrition = memberSelectedUsdaNutrition(candidate, portionGrams);
  if (!nutrition) return null;
  const scaled = scaleUsdaNutrition(nutrition, portionGrams);
  if (Object.values(scaled).every(value => value === null)) return null;
  return {
    ...entry,
    calories: scaled.calories, protein: scaled.protein, carbs: scaled.carbs, fat: scaled.fat, fiber: scaled.fiber,
    nutritionStatus: 'member-confirmed-estimate',
    sourceAttribution: `USDA FoodData Central record ${nutrition.foodId} (${nutrition.recordName}; ${nutrition.dataType}; values per 100 g) was selected by the member for the recognized photo food “${entry.name}” and scaled to its previously reviewed ${Math.round(portionGrams)} g portion. Photo identification remains an estimate; no food identity or nutrient value was inferred automatically.`,
    providerRecordId: nutrition.foodId, nutritionSource: nutrition.source, nutritionBasis: nutrition.basis,
    nutritionDataType: nutrition.dataType, nutritionRecordName: nutrition.recordName, nutritionBasisValues: nutrition.nutrientsPer100g,
    syncStatus: 'pending',
  };
}

export function scaleMealEstimate(estimate: MealEstimate, grams: number) {
  return scaleUsdaNutrition(estimate.nutrition, grams);
}

export type MealReviewNutrientTotal = { value: number | null; complete: boolean };
export type MealReviewNutritionTotals = {
  calories: MealReviewNutrientTotal;
  protein: MealReviewNutrientTotal;
  carbs: MealReviewNutrientTotal;
  fat: MealReviewNutrientTotal;
  fiber: MealReviewNutrientTotal;
};

/** Sum only verified matched nutrients at each reviewed portion; never turn unknown into zero. */
export function mealReviewNutritionTotals(rows: readonly MealReview[]): MealReviewNutritionTotals {
  const keys = ['calories', 'protein', 'carbs', 'fat', 'fiber'] as const;
  const sums = Object.fromEntries(keys.map(key => [key, { total: 0, known: 0, missing: 0 }])) as Record<typeof keys[number], { total: number; known: number; missing: number }>;
  for (const row of rows) {
    const identityChanged = Boolean(row.identityEdited) || row.name.trim() !== row.estimate.name;
    let scaled: ReturnType<typeof scaleMealEstimate> | null = null;
    if (!identityChanged && Number.isFinite(row.grams) && row.grams >= 1 && row.grams <= 2000) {
      try { scaled = scaleMealReviewNutrition(row, row.grams); } catch { scaled = null; }
    }
    for (const key of keys) {
      const value = scaled?.[key] ?? null;
      if (typeof value === 'number' && Number.isFinite(value)) {
        sums[key].total += value;
        sums[key].known += 1;
      } else sums[key].missing += 1;
    }
  }
  return Object.fromEntries(keys.map(key => [key, {
    value: sums[key].known ? round(sums[key].total) : null,
    complete: rows.length > 0 && sums[key].missing === 0,
  }])) as MealReviewNutritionTotals;
}

export function scaleMealReviewNutrition(row: MealReview, grams: number) {
  if (row.memberEnteredNutrition && row.memberEnteredBasisGrams && Number.isFinite(grams) && grams >= 1 && grams <= 2000) {
    const scale = (value: number | null) => value === null ? null : round(value * grams / row.memberEnteredBasisGrams!);
    return { calories: scale(row.memberEnteredNutrition.calories), protein: scale(row.memberEnteredNutrition.protein), carbs: scale(row.memberEnteredNutrition.carbs), fat: scale(row.memberEnteredNutrition.fat), fiber: scale(row.memberEnteredNutrition.fiber) };
  }
  return scaleMealEstimate(row.estimate, grams);
}

export function canApplyMealRecognitionResult(requestMemberId: string, activeMemberId: string | null) {
  return Boolean(requestMemberId && activeMemberId === requestMemberId);
}

function requestEntryId(requestId: string, index: number) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) || index < 0 || index > MEAL_SCAN_MAX_LINES - 1) throw new Error('Invalid meal review identifier.');
  return `${requestId.slice(0, 24)}${index.toString(16).padStart(12, '0')}`;
}

export function confirmedMealReviewsToDiaryEntries(rows: readonly MealReview[], requestId: string, day: string, meal: string) {
  if (!rows.length || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Snacks'].includes(meal)) throw new Error('Choose a valid diary day and meal.');
  if (rows.length > MEAL_SCAN_MAX_LINES || rows.some(row => !row.name.trim() || !Number.isFinite(row.grams) || row.grams < 1 || row.grams > 2000)) throw new Error('Review every food name and portion before saving.');
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Remove duplicate food rows before saving.');
  return rows.map((row, index) => {
    const corrected = Boolean(row.identityEdited) || row.name.trim() !== row.estimate.name;
    const matched = !corrected && row.estimate.nutrition.status === 'usda_matched';
    const scaled = !corrected && row.memberEnteredNutrition ? scaleMealReviewNutrition(row, row.grams) : matched ? scaleMealEstimate(row.estimate, row.grams) : null;
    const nutritionAvailable = Boolean(scaled && Object.values(scaled).some(value => value !== null));
    const matchDescription = row.estimate.nutrition.recordMatch === 'member_selected_search' ? 'member-selected USDA search record' : 'USDA FoodData Central record';
    const provenance = !corrected && row.memberEnteredNutrition && nutritionAvailable
      ? `Member-entered nutrition values for ${Math.round(row.memberEnteredBasisGrams || row.grams)} g, scaled to ${Math.round(row.grams)} g.`
      : matched && nutritionAvailable
      ? `${matchDescription} ${row.estimate.nutrition.foodId} (${row.estimate.nutrition.recordName}; ${row.estimate.nutrition.dataType}; values per 100 g) scaled to member-reviewed visual portion ${Math.round(row.grams)} g. AI identification confidence: ${row.estimate.confidence}.${row.estimate.uncertainty ? ` ${row.estimate.uncertainty}` : ''}`
      : corrected
        ? `Member corrected AI photo label (original estimate: ${row.estimate.name}); USDA association and nutrients cleared because they may describe a different food. Nutrition is unavailable until entered or matched to a verified source.`
        : `AI visual estimate, ${row.estimate.confidence} confidence; member-confirmed approximate ${Math.round(row.grams)} g portion. USDA nutrition unavailable for this food; no nutrients were inferred.${row.estimate.uncertainty ? ` ${row.estimate.uncertainty}` : ''}`;
    return { id: requestEntryId(requestId, index), name: row.name.trim(), day, meal: meal === 'Snacks' ? 'Snack' : meal, portion: `${Math.round(row.grams)} g`, quantity: Math.round(row.grams),
      calories: scaled?.calories ?? null, protein: scaled?.protein ?? null, carbs: scaled?.carbs ?? null, fat: scaled?.fat ?? null, fiber: scaled?.fiber ?? null,
      providerRecordId: matched && nutritionAvailable ? row.estimate.nutrition.foodId : null,
      nutritionSource: matched && nutritionAvailable ? row.estimate.nutrition.source : null,
      nutritionBasis: matched && nutritionAvailable ? row.estimate.nutrition.basis : null,
      nutritionDataType: matched && nutritionAvailable ? row.estimate.nutrition.dataType : null,
      nutritionRecordName: matched && nutritionAvailable ? row.estimate.nutrition.recordName : null,
      nutritionBasisValues: matched && nutritionAvailable ? row.estimate.nutrition.nutrientsPer100g : null,
      source: row.memberEnteredNutrition && !corrected ? 'Member-entered food' : corrected ? 'Member-corrected photo label' : 'AI photo estimate',
      nutritionStatus: row.memberEnteredNutrition && !corrected ? nutritionAvailable ? 'user-supplied' as const : 'incomplete' as const : corrected || !nutritionAvailable ? 'incomplete' as const : 'member-confirmed-estimate' as const, syncStatus: 'pending' as const,
      sourceAttribution: provenance };
  });
}

function round(value: number | null) { return value === null ? null : Math.round(value * 10) / 10; }
