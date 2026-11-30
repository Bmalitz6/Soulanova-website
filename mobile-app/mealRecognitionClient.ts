import { supabase } from './supabase';
import { formatMealScanResetUtc, isOwnerFieldDevelopmentMealRecognitionEnabled, mealRecognitionFailureCategory, validateMealRecognitionInput, validateMealRecognitionResponse, validateMealScanAllowance, type MealRecognitionResult, type MealScanAllowance } from './soulFuelMealRecognitionCore';
import { SOULFUEL_MEAL_SCAN_BUILD_CONFIG } from './soulFuelMealScanBuildConfig.generated';

// Recognition can be enabled only in an explicitly opted-in owner-field
// Development archive. The project and project-ref checks make a Production
// Supabase bundle fail closed even if an unrelated build variable is set.
const expectedEnabledBuildMarker = 'soulfuel.meal-recognition.owner-field.v1.enabled.rhkaerduobytsmezllpe';
export const SOULFUEL_MEAL_RECOGNITION_BUILD_MARKER = SOULFUEL_MEAL_SCAN_BUILD_CONFIG.marker;
export const SOULFUEL_MEAL_SCAN_ENABLED = SOULFUEL_MEAL_SCAN_BUILD_CONFIG.enabled === true &&
  SOULFUEL_MEAL_SCAN_BUILD_CONFIG.projectRef === 'rhkaerduobytsmezllpe' &&
  SOULFUEL_MEAL_RECOGNITION_BUILD_MARKER === expectedEnabledBuildMarker &&
  isOwnerFieldDevelopmentMealRecognitionEnabled({
  enabled: process.env.EXPO_PUBLIC_SOULFUEL_MEAL_SCAN_ENABLED,
  ownerField: process.env.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST,
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
  projectRef: process.env.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF,
});

export class MealRecognitionError extends Error {
  constructor(readonly category: 'not_configured' | 'unauthenticated' | 'entitlement_required' | 'daily_limit' | 'budget_limit' | 'duplicate' | 'consent_required' | 'invalid_image' | 'service_unavailable' | 'network_error' | 'provider_error', readonly scanAllowance?: MealScanAllowance) {
    super(category === 'not_configured' ? 'Meal photo analysis is not enabled in this Development environment.'
      : category === 'unauthenticated' ? 'Sign in again before analyzing a meal photo.'
      : category === 'entitlement_required' ? 'Meal photo analysis is not included with this account. You can still search or enter foods manually.'
      : category === 'daily_limit' ? `No meal-photo scans remain today. The service allowance resets at ${scanAllowance ? formatMealScanResetUtc(scanAllowance.resetsAtUtc) : 'midnight UTC'}. Food Search and manual entry remain available.`
      : category === 'budget_limit' ? 'Meal photo analysis is temporarily unavailable. You can still add foods manually.'
      : category === 'duplicate' ? 'This photo request was already used. Start a new review to submit another request.'
      : category === 'consent_required' ? 'Photo processing consent is required. Your photo was not analyzed.'
      : category === 'invalid_image' ? 'This photo could not be verified as a JPEG, PNG, or WebP image. Choose another photo and confirm upload consent. No meal was analyzed or saved.'
      : category === 'service_unavailable' ? 'Meal photo analysis is temporarily unavailable. You can search or enter foods manually.'
      : category === 'network_error' ? 'Meal analysis could not reach the service. Your photo remains unsaved.'
      : 'Meal analysis could not complete. Your photo remains unsaved.');
    this.name = 'MealRecognitionError';
  }
}

export async function recognizeMealPhoto(expectedMemberId: string, requestId: string, imageMimeType: string, imageBase64: string, processingConsent: boolean): Promise<MealRecognitionResult> {
  if (!SOULFUEL_MEAL_SCAN_ENABLED) throw new MealRecognitionError('not_configured');
  if (!supabase) throw new MealRecognitionError('not_configured');
  const input = validateMealRecognitionInput({ requestId, imageMimeType, imageBase64, processingConsent });
  if (!input) throw new MealRecognitionError('invalid_image');
  const { data, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !data.user || data.user.is_anonymous || data.user.id !== expectedMemberId) throw new MealRecognitionError('unauthenticated');
  const { data: response, error } = await supabase.functions.invoke('soulfuel-meal-recognition', { body: input });
  if (error) {
    const context = (error as { context?: unknown }).context;
    let status: unknown, scanAllowance: MealScanAllowance | undefined;
    if (context instanceof Response) { try { const body = await context.clone().json() as { status?: unknown; scanAllowance?: unknown }; status = body.status; scanAllowance = validateMealScanAllowance(body.scanAllowance) || undefined; } catch { /* do not expose provider responses */ } }
    const category = mealRecognitionFailureCategory(status, error.name);
    if (category !== 'provider_error') throw new MealRecognitionError(category, scanAllowance);
    throw new MealRecognitionError('provider_error');
  }
  const result = validateMealRecognitionResponse(response);
  if (!result) throw new MealRecognitionError('provider_error');
  return result;
}
