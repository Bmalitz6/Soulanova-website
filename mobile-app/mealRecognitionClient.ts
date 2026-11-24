import { supabase } from './supabase';
import { validateMealEstimates, validateMealRecognitionInput, type MealEstimate } from './soulFuelMealRecognitionCore';

// Real AI recognition requires a separate privacy, provider, and cost approval.
// A local environment variable alone must never activate image transmission.
export const SOULFUEL_MEAL_SCAN_ENABLED = false;

export class MealRecognitionError extends Error {
  constructor(readonly category: 'not_configured' | 'unauthenticated' | 'daily_limit' | 'budget_limit' | 'duplicate' | 'network_error' | 'provider_error') {
    super(category === 'not_configured' ? 'Meal photo analysis is not enabled in this Development environment.'
      : category === 'unauthenticated' ? 'Sign in again before analyzing a meal photo.'
      : category === 'daily_limit' ? 'You have reached today’s meal photo limit. You can still add foods manually.'
      : category === 'budget_limit' ? 'Meal photo analysis is temporarily unavailable. You can still add foods manually.'
      : category === 'duplicate' ? 'This photo request was already used. Start a new review to submit another request.'
      : category === 'network_error' ? 'Meal analysis could not reach the service. Your photo remains unsaved.'
      : 'Meal analysis could not complete. Your photo remains unsaved.');
    this.name = 'MealRecognitionError';
  }
}

export async function recognizeMealPhoto(expectedMemberId: string, requestId: string, imageMimeType: string, imageBase64: string, processingConsent: boolean): Promise<MealEstimate[]> {
  if (!SOULFUEL_MEAL_SCAN_ENABLED) throw new MealRecognitionError('not_configured');
  if (!supabase) throw new MealRecognitionError('not_configured');
  const input = validateMealRecognitionInput({ requestId, imageMimeType, imageBase64, processingConsent });
  if (!input) throw new MealRecognitionError('provider_error');
  const { data, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !data.user || data.user.is_anonymous || data.user.id !== expectedMemberId) throw new MealRecognitionError('unauthenticated');
  const { data: response, error } = await supabase.functions.invoke('soulfuel-meal-recognition', { body: input });
  if (error) {
    const context = (error as { context?: unknown }).context;
    let status: unknown;
    if (context instanceof Response) { try { status = (await context.clone().json() as { status?: unknown }).status; } catch { /* do not expose provider responses */ } }
    if (status === 'not_configured') throw new MealRecognitionError('not_configured');
    if (status === 'unauthenticated') throw new MealRecognitionError('unauthenticated');
    if (status === 'daily_photo_limit') throw new MealRecognitionError('daily_limit');
    if (status === 'daily_budget_limit') throw new MealRecognitionError('budget_limit');
    if (status === 'request_already_used') throw new MealRecognitionError('duplicate');
    if (error.name === 'FunctionsFetchError') throw new MealRecognitionError('network_error');
    throw new MealRecognitionError('provider_error');
  }
  if (!response || typeof response !== 'object' || (response as Record<string, unknown>).status !== 'estimated') throw new MealRecognitionError('provider_error');
  const estimates = validateMealEstimates(response);
  if (!estimates) throw new MealRecognitionError('provider_error');
  return estimates;
}
