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

/** Enables the member surface only for the explicit Development-backed beta artifact. */
export function golfMemberBetaBuildAllowed(input: {
  channel?: string; enabled?: string; projectUrl?: string; projectRef?: string;
}) {
  if (input.channel !== 'internal-beta' || input.enabled !== 'true' || input.projectRef !== INTERNAL_GOLF_PROJECT) return false;
  try {
    return new URL(input.projectUrl ?? '').href === `https://${INTERNAL_GOLF_PROJECT}.supabase.co/`;
  } catch { return false; }
}

export const golfMemberBetaEnabled = golfMemberBetaBuildAllowed({
  channel: process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL,
  enabled: process.env.EXPO_PUBLIC_SOULGOLF_INTERNAL_BETA,
  projectUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
  projectRef: process.env.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF,
});

/** Production course discovery is separate from Development diagnostics. */
export function productionGolfBuildAllowed(input:{enabled?:string;projectUrl?:string}) {
  if(input.enabled!=='true')return false;
  try{return new URL(input.projectUrl??'').href==='https://dscbavbnlubfmfhudqwy.supabase.co/';}
  catch{return false;}
}

export const productionGolfEnabled=productionGolfBuildAllowed({
  enabled:process.env.EXPO_PUBLIC_SOULGOLF_PRODUCTION_ENABLED,
  projectUrl:process.env.EXPO_PUBLIC_SUPABASE_URL,
});
