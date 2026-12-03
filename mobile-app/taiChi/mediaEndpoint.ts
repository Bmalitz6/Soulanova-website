/**
 * Resolve the protected media function from the app's validated Supabase
 * project. `supabase.ts` accepts only the Development or Production project;
 * the function performs member-session and entitlement checks server-side.
 */
export function getTaiChiMediaEndpoint(projectUrl: string | null | undefined): string | null {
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
    return `${parsed.origin}/functions/v1/membership-tai-chi-media`;
  } catch {
    return null;
  }
}
