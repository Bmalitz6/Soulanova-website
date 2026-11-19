export type FoodDataFailureCategory = 'not_configured' | 'unauthenticated' | 'rate_limited' | 'network_error' | 'provider_error';

export function categorizeFoodFunctionFailure(status: number, bodyStatus: unknown, errorName = ''): FoodDataFailureCategory {
  if (bodyStatus === 'not_configured') return 'not_configured';
  if (bodyStatus === 'network_error' || /fetch|network/i.test(errorName)) return 'network_error';
  if (status === 401 || status === 403 || bodyStatus === 'unauthenticated') return 'unauthenticated';
  if (status === 429 || bodyStatus === 'rate_limited') return 'rate_limited';
  return 'provider_error';
}
