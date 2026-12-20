/**
 * Resolve the protected media function from the app's validated Supabase
 * project. `supabase.ts` accepts only the Development or Production project;
 * the function performs member-session and entitlement checks server-side.
 */
export const airPlayV2Endpoint='https://rhkaerduobytsmezllpe.supabase.co/functions/v1/tai-chi-airplay-v2';
export function getTaiChiMediaEndpoint(projectUrl: string | null | undefined,channel=process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL): string | null {
  if (!projectUrl) return null;
  try {
    const parsed = new URL(projectUrl);
    const approvedHosts = new Set([
      'rhkaerduobytsmezllpe.supabase.co',
      'dscbavbnlubfmfhudqwy.supabase.co',
    ]);
    if (
      parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port ||
      parsed.search || parsed.hash || (parsed.pathname !== '' && parsed.pathname !== '/') ||
      !approvedHosts.has(parsed.hostname.toLowerCase())
    ) return null;
    if(parsed.hostname==='dscbavbnlubfmfhudqwy.supabase.co'&&(channel==='v2-internal-testflight'||channel==='v2-external-testflight'))return airPlayV2Endpoint;
    return `${parsed.origin}/functions/v1/membership-tai-chi-media`;
  } catch {
    return null;
  }
}
