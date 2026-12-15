export const productionOrigin = 'https://dscbavbnlubfmfhudqwy.supabase.co';

export async function requireProductionMember(request, {origin, publishableKey, fetcher = fetch}) {
  if (origin !== productionOrigin || !publishableKey) return {status: 503, code: 'MEMBERSHIP_UNAVAILABLE'};
  const authorization = request.headers.get('authorization');
  if (!authorization || !/^Bearer [^\s]+$/.test(authorization)) return {status: 401, code: 'AUTH_REQUIRED'};
  const headers = {authorization, apikey: publishableKey, accept: 'application/json'};
  try {
    const userResponse = await fetcher(origin + '/auth/v1/user', {
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(4000)
    });
    if (userResponse.status === 401 || userResponse.status === 403) return {status: 401, code: 'AUTH_REQUIRED'};
    if (!userResponse.ok) return {status: 503, code: 'MEMBERSHIP_UNAVAILABLE'};
    const user = await userResponse.json();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(user.id || '') ||
        user.is_anonymous !== false) return {status: 401, code: 'AUTH_REQUIRED'};

    const accessResponse = await fetcher(origin + '/rest/v1/rpc/soulanova_get_my_all_access', {
      method: 'POST',
      headers: {...headers, 'content-type': 'application/json'},
      body: '{}',
      redirect: 'error',
      signal: AbortSignal.timeout(4000)
    });
    if (!accessResponse.ok) return {status: 503, code: 'MEMBERSHIP_UNAVAILABLE'};
    const access = await accessResponse.json();
    if (access?.schemaVersion !== 1 || access.memberId !== user.id || access.entitlementKey !== 'soulanova_all_access' ||
        typeof access.active !== 'boolean') return {status: 503, code: 'MEMBERSHIP_UNAVAILABLE'};
    if (!access.active || !(Date.parse(access.accessUntil) > Date.now())) return {status: 403, code: 'ENTITLEMENT_REQUIRED'};
    return {status: 200, memberId: user.id};
  } catch {
    return {status: 503, code: 'MEMBERSHIP_UNAVAILABLE'};
  }
}
