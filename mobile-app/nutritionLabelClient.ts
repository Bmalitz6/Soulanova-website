import { supabase } from './supabase';
import { formatMealScanResetUtc, mealRecognitionFailureCategory, validateMealRecognitionInput, validateMealScanAllowance, type MealScanAllowance } from './soulFuelMealRecognitionCore';
import { validateNutritionLabelTranscription, type NutritionLabelTranscription } from './nutritionLabelCore';

export class NutritionLabelScanError extends Error {
  constructor(readonly category: 'not_configured' | 'unauthenticated' | 'entitlement_required' | 'daily_limit' | 'budget_limit' | 'duplicate' | 'consent_required' | 'invalid_image' | 'service_unavailable' | 'network_error' | 'provider_error', readonly scanAllowance?: MealScanAllowance) {
    super(category === 'not_configured' ? 'Label scanning is unavailable. Enter the package values manually.'
      : category === 'unauthenticated' ? 'Sign in again before scanning a nutrition label.'
      : category === 'entitlement_required' ? 'Label scanning is not included with this account. Manual entry remains available.'
      : category === 'daily_limit' ? `No photo scans remain today. The allowance resets at ${scanAllowance ? formatMealScanResetUtc(scanAllowance.resetsAtUtc) : 'midnight UTC'}. Manual entry remains available.`
      : category === 'budget_limit' ? 'Label scanning is temporarily unavailable. Enter the package values manually.'
      : category === 'duplicate' ? 'This label request was already used. Start a new scan to submit another image.'
      : category === 'consent_required' ? 'Consent is required before the label photo can be processed.'
      : category === 'invalid_image' ? 'This image could not be verified. Choose another label photo; it was not sent.'
      : category === 'service_unavailable' ? 'Label scanning is temporarily unavailable. Manual entry remains available.'
      : category === 'network_error' ? 'The label could not reach the service. Enter the package values manually.'
      : 'The label could not be read. Enter the package values manually.');
    this.name = 'NutritionLabelScanError';
  }
}

export async function scanNutritionLabel(expectedMemberId: string, requestId: string, imageMimeType: string, imageBase64: string, processingConsent: boolean): Promise<NutritionLabelTranscription> {
  if (!supabase) throw new NutritionLabelScanError('not_configured');
  const input = validateMealRecognitionInput({ requestId, imageMimeType, imageBase64, processingConsent });
  if (!input) throw new NutritionLabelScanError(processingConsent ? 'invalid_image' : 'consent_required');
  const { data, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !data.user || data.user.is_anonymous || data.user.id !== expectedMemberId) throw new NutritionLabelScanError('unauthenticated');
  const { data: response, error } = await supabase.functions.invoke('soulfuel-meal-recognition', { body: { ...input, scanType: 'nutrition_label' } });
  if (error) {
    const context = (error as { context?: unknown }).context;
    let status: unknown, scanAllowance: MealScanAllowance | undefined;
    if (context instanceof Response) { try { const body = await context.clone().json() as { status?: unknown; scanAllowance?: unknown }; status = body.status; scanAllowance = validateMealScanAllowance(body.scanAllowance) || undefined; } catch { /* Keep provider response details private. */ } }
    const category = mealRecognitionFailureCategory(status, error.name);
    throw new NutritionLabelScanError(category, scanAllowance);
  }
  const result = validateNutritionLabelTranscription(response);
  if (!result) throw new NutritionLabelScanError('provider_error');
  return result;
}
