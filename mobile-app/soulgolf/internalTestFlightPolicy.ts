// Build configuration is not a server authorization boundary. Provider access must
// independently verify member/tester entitlement. No provider requests here.
export const INTERNAL_GOLF_PROJECT = 'rhkaerduobytsmezllpe';
export function internalGolfTestFlightAllowed(input: {
  channel?: string; enabled?: string; projectUrl?: string; projectRef?: string;
  ownerId?: string; verifiedMemberId?: string; anonymous?: boolean;
}) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (input.channel !== 'internal-beta' || input.enabled !== 'true' || input.projectRef !== INTERNAL_GOLF_PROJECT || input.anonymous !== false || !input.ownerId || !input.verifiedMemberId || !uuid.test(input.ownerId) || !uuid.test(input.verifiedMemberId) || input.ownerId.toLowerCase() !== input.verifiedMemberId.toLowerCase()) return false;
  try {
    const url = new URL(input.projectUrl ?? '');
    return url.href === `https://${INTERNAL_GOLF_PROJECT}.supabase.co/`;
  } catch { return false; }
}
