const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Owner-only gate for the local Chair Yoga preview. Missing or malformed IDs fail closed. */
export function canOpenChairYogaOwnerPreview(
  accessEnabled: boolean,
  authenticatedUserId: string | null | undefined,
  configuredOwnerUserId: string | null | undefined,
): boolean {
  if (!accessEnabled || !authenticatedUserId || !configuredOwnerUserId) return false;
  if (!UUID_PATTERN.test(authenticatedUserId) || !UUID_PATTERN.test(configuredOwnerUserId)) return false;
  return authenticatedUserId.toLowerCase() === configuredOwnerUserId.toLowerCase();
}

export const chairYogaOwnerUserId = process.env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_OWNER_USER_ID;
