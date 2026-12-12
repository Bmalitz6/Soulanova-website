export type DiaryNutrition = Record<string, number | string | boolean | null | Record<string, number | string | null>>;
export type LocalDiarySyncEntry = {
  id: string;
  name: string;
  meal: string;
  day: string;
  portion: string;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  sugar?: number | null;
  fiber?: number | null;
  sodiumMg?: number | null;
  water?: number | null;
  source?: string;
  nutritionStatus?: 'verified' | 'provider-reported' | 'user-supplied' | 'estimated' | 'member-confirmed-estimate' | 'incomplete';
  sourceAttribution?: string | null;
  barcode?: string | null;
  providerRecordId?: string | null;
  nutritionSource?: string | null;
  nutritionBasis?: string | null;
  nutritionDataType?: string | null;
  nutritionRecordName?: string | null;
  nutritionBasisValues?: Record<string, number | null> | null;
  nutritionLabelValues?: Record<string, number | null> | null;
  nutritionLabelConfidence?: Record<string, number | null> | null;
  score?: number | null;
  foodScore?: number | null;
  scoreBand?: string | null;
  foodScoreBand?: string | null;
  scoreMethod?: string | null;
  foodScoreMethod?: string | null;
  scoreEvidence?: string | null;
  syncStatus?: 'pending' | 'synced' | 'local-only';
  quantity?: number;
};

export type RemoteNutritionEntry = {
  id: string;
  consumed_at: string;
  meal_type: string;
  food_name: string;
  quantity: number;
  serving_description: string;
  nutrients: unknown;
  source: string;
  barcode: string | null;
};

export function parseLocalDiaryEntries(raw: string | null): LocalDiarySyncEntry[] {
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Saved food diary has an invalid format.');
  return parsed as LocalDiarySyncEntry[];
}

/** Verify the fields needed to recover a reviewed photo meal before leaving review. */
export function reviewedDiaryEntriesReadBack(expected: readonly LocalDiarySyncEntry[], actual: readonly LocalDiarySyncEntry[]): boolean {
  const byId = new Map(actual.map(entry => [entry.id, entry]));
  const keys: readonly (keyof LocalDiarySyncEntry)[] = [
    'id','name','day','meal','portion','quantity','calories','protein','carbs','fat','fiber',
    'nutritionStatus','source','sourceAttribution','providerRecordId','nutritionSource','nutritionBasis',
    'nutritionDataType','nutritionRecordName','nutritionBasisValues','nutritionLabelValues','nutritionLabelConfidence','score','scoreBand','scoreMethod','scoreEvidence',
  ];
  return expected.length > 0 && expected.every(entry => {
    const saved = byId.get(entry.id);
    return Boolean(saved && keys.every(key => JSON.stringify(saved[key] ?? null) === JSON.stringify(entry[key] ?? null)));
  });
}

export async function persistReviewedDiaryEntriesWithReadback(
  storage: { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> },
  key: string,
  entries: readonly LocalDiarySyncEntry[],
  expected: readonly LocalDiarySyncEntry[],
): Promise<LocalDiarySyncEntry[]> {
  await storage.setItem(key, JSON.stringify(entries));
  const readBack = parseLocalDiaryEntries(await storage.getItem(key));
  if (!reviewedDiaryEntriesReadBack(expected, readBack)) throw new Error('Saved diary readback did not match the reviewed entries.');
  return readBack;
}

const MEAL_TO_DB: Record<string, string> = { Breakfast: 'breakfast', Lunch: 'lunch', Dinner: 'dinner', Snack: 'snack', Snacks: 'snack' };
const DB_TO_MEAL: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
const finite = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

export function pendingDiaryEntries(entries: readonly LocalDiarySyncEntry[]): LocalDiarySyncEntry[] {
  return entries.filter(entry => entry.syncStatus === 'pending');
}

const DIARY_SYNC_RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000, 60_000] as const;

/** Bounded automatic retries; a later app/session refresh can resume after the cap. */
export function diarySyncRetryDelayMs(attempt: number): number | null {
  if (!Number.isInteger(attempt) || attempt < 0) return null;
  return DIARY_SYNC_RETRY_DELAYS_MS[attempt] ?? null;
}

export function omitTombstonedDiaryEntries(entries: readonly LocalDiarySyncEntry[], deletedIds: readonly string[]): LocalDiarySyncEntry[] {
  const deleted = new Set(deletedIds);
  return entries.filter(entry => !deleted.has(entry.id));
}

export function legacyLocalDiaryEntries(entries: readonly LocalDiarySyncEntry[]): LocalDiarySyncEntry[] {
  return entries.filter(entry => !entry.syncStatus || entry.syncStatus === 'local-only');
}

export function makeRemoteDiaryPayload(entry: LocalDiarySyncEntry) {
  const mealType = MEAL_TO_DB[entry.meal];
  if (!mealType) throw new Error('Choose breakfast, lunch, dinner, or snack.');
  const consumedAt = new Date(`${entry.day}T12:00:00`).toISOString();
  const nutrients: DiaryNutrition = {
    local_day: entry.day,
    calories: finite(entry.calories), protein: finite(entry.protein), carbs: finite(entry.carbs),
    fat: finite(entry.fat), total_sugar: finite(entry.sugar), fiber: finite(entry.fiber),
    sodium_mg: finite(entry.sodiumMg), water: finite(entry.water),
    nutrition_status: entry.nutritionStatus ?? 'incomplete',
    source_attribution: entry.sourceAttribution ?? null,
    provider_record_id: entry.providerRecordId ?? null,
    nutrition_source: entry.nutritionSource ?? null,
    nutrition_basis: entry.nutritionBasis ?? null,
    nutrition_data_type: entry.nutritionDataType ?? null,
    nutrition_record_name: entry.nutritionRecordName ?? null,
    nutrition_basis_values: entry.nutritionBasisValues ?? null,
    nutrition_label_values: entry.nutritionLabelValues ?? null,
    nutrition_label_confidence: entry.nutritionLabelConfidence ?? null,
    food_score: entry.foodScore ?? entry.score ?? null,
    food_score_band: entry.foodScoreBand ?? entry.scoreBand ?? null,
    food_score_method: entry.foodScoreMethod ?? entry.scoreMethod ?? null,
    food_score_evidence: entry.scoreEvidence ?? null,
    portion: entry.portion,
  };
  const source = entry.source === 'Manual entry' ? 'manual' : entry.source === 'Open Food Facts' || entry.source === 'USDA FoodData Central' ? 'barcode' : 'custom';
  return {
    p_entry_id: entry.id,
    p_consumed_at: consumedAt,
    p_meal_type: mealType,
    p_food_name: entry.name.trim(),
    p_quantity: entry.quantity && entry.quantity > 0 ? entry.quantity : 1,
    p_serving_description: entry.portion.trim() || 'serving',
    p_nutrients: nutrients,
    p_source: source,
    p_barcode: entry.barcode ?? null,
  };
}

export function normalizeRemoteDiaryEntry(row: RemoteNutritionEntry): LocalDiarySyncEntry {
  const nutrients = row.nutrients && typeof row.nutrients === 'object' && !Array.isArray(row.nutrients)
    ? row.nutrients as Record<string, unknown> : {};
  const date = new Date(row.consumed_at);
  const storedDay = typeof nutrients.local_day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nutrients.local_day) ? nutrients.local_day : null;
  const day = storedDay || (Number.isFinite(date.getTime()) ? [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-') : '');
  const nutritionStatus = ['verified', 'provider-reported', 'user-supplied', 'estimated', 'member-confirmed-estimate', 'incomplete'].includes(String(nutrients.nutrition_status))
    ? nutrients.nutrition_status as LocalDiarySyncEntry['nutritionStatus'] : 'incomplete';
  return {
    id: row.id, name: row.food_name, meal: DB_TO_MEAL[row.meal_type] || 'Snack', day,
    portion: row.serving_description || 'serving', quantity: finite(row.quantity) || 1, calories: finite(nutrients.calories),
    protein: finite(nutrients.protein), carbs: finite(nutrients.carbs), fat: finite(nutrients.fat),
    sugar: finite(nutrients.total_sugar), fiber: finite(nutrients.fiber), sodiumMg: finite(nutrients.sodium_mg),
    water: finite(nutrients.water), source: row.source, nutritionStatus,
    sourceAttribution: typeof nutrients.source_attribution === 'string' ? nutrients.source_attribution : null,
    providerRecordId: typeof nutrients.provider_record_id === 'string' ? nutrients.provider_record_id : null,
    nutritionSource: typeof nutrients.nutrition_source === 'string' ? nutrients.nutrition_source : null,
    nutritionBasis: typeof nutrients.nutrition_basis === 'string' ? nutrients.nutrition_basis : null,
    nutritionDataType: typeof nutrients.nutrition_data_type === 'string' ? nutrients.nutrition_data_type : null,
    nutritionRecordName: typeof nutrients.nutrition_record_name === 'string' ? nutrients.nutrition_record_name : null,
    nutritionBasisValues: normalizeBasisValues(nutrients.nutrition_basis_values),
    nutritionLabelValues: normalizeLabelValues(nutrients.nutrition_label_values, false),
    nutritionLabelConfidence: normalizeLabelValues(nutrients.nutrition_label_confidence, true),
    score: finite(nutrients.food_score),
    scoreBand: typeof nutrients.food_score_band === 'string' ? nutrients.food_score_band : null,
    scoreMethod: typeof nutrients.food_score_method === 'string' ? nutrients.food_score_method : null,
    scoreEvidence: typeof nutrients.food_score_evidence === 'string' ? nutrients.food_score_evidence : null,
    barcode: row.barcode, syncStatus: 'synced',
  };
}

function normalizeBasisValues(value: unknown): Record<string, number | null> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const keys = ['caloriesKcal', 'proteinG', 'carbohydratesG', 'fatG', 'fiberG'];
  if (Object.keys(source).length !== keys.length || Object.keys(source).some(key => !keys.includes(key)) || keys.some(key => !(key in source) || (source[key] !== null && finite(source[key]) === null))) return null;
  return Object.fromEntries(keys.map(key => [key, finite(source[key])])) as Record<string, number | null>;
}

const LABEL_NUTRIENT_KEYS = ['caloriesKcal','totalFatG','saturatedFatG','transFatG','cholesterolMg','sodiumMg','totalCarbohydratesG','dietaryFiberG','totalSugarsG','addedSugarsG','proteinG'] as const;
function normalizeLabelValues(value: unknown, confidence: boolean): Record<string, number | null> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  if (Object.keys(source).length !== LABEL_NUTRIENT_KEYS.length || Object.keys(source).some(key => !(LABEL_NUTRIENT_KEYS as readonly string[]).includes(key))) return null;
  for (const key of LABEL_NUTRIENT_KEYS) {
    const item = source[key];
    if (item !== null && (typeof item !== 'number' || !Number.isFinite(item) || item < 0 || (confidence && item > 1))) return null;
  }
  return Object.fromEntries(LABEL_NUTRIENT_KEYS.map(key => [key, source[key]])) as Record<string, number | null>;
}

export function mergeDiaryWithoutLegacyUpload(local: readonly LocalDiarySyncEntry[], remote: readonly LocalDiarySyncEntry[]) {
  const byId = new Map<string, LocalDiarySyncEntry>();
  for (const entry of remote) byId.set(entry.id, entry);
  for (const entry of local) {
    if (entry.syncStatus === 'pending' || !entry.syncStatus || entry.syncStatus === 'local-only') {
      if (!byId.has(entry.id)) byId.set(entry.id, entry);
    }
  }
  return [...byId.values()].sort((a, b) => `${a.day}:${a.meal}:${a.name}`.localeCompare(`${b.day}:${b.meal}:${b.name}`));
}
