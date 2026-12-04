const DEV_URL = 'https://rhkaerduobytsmezllpe.supabase.co';
const INVITATION_ORIGIN = 'https://soulanova-sms-compliance.vercel.app';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{32,128}$/;
const HASH = /^[a-f0-9]{64}$/;
const corsHeaders = (origin) => ({
  ...(origin === INVITATION_ORIGIN ? { 'access-control-allow-origin': INVITATION_ORIGIN } : {}),
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type',
  'access-control-max-age': '600',
  vary: 'Origin',
});
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store', pragma:'no-cache', ...headers },
});

/** @param {{ env?: ((name:string)=>string) | Record<string,string>, fetchImpl?: typeof fetch, cryptoImpl?: Crypto }} options */
export function createMembershipInvitationAcceptHandler({ env, fetchImpl = fetch, cryptoImpl = globalThis.crypto } = {}) {
  const readEnv = typeof env === 'function' ? env : name => env?.[name] ?? '';
  async function callJson(url, init) {
    const response = await fetchImpl(url, { ...init, redirect:'error' });
    if (!response.ok) throw new Error('UPSTREAM_REJECTED');
    return response.status === 204 ? null : await response.json();
  }
  return async function handle(request) {
    let route;
    try { route = new URL(request.url); } catch { return json(400, { error:'INVALID_REQUEST' }); }
    const origin = request.headers.get('origin');
    const headers = corsHeaders(origin);
    if (request.method === 'OPTIONS') return new Response(null, { status:204, headers });
    if (origin !== INVITATION_ORIGIN) return json(403, { error:'ORIGIN_NOT_ALLOWED' }, headers);
    const supabaseUrl = readEnv('SUPABASE_URL');
    const anonKey = readEnv('SUPABASE_ANON_KEY');
    const serviceKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');
    if (supabaseUrl !== DEV_URL || !anonKey || !serviceKey) return json(503, { error:'INVITATION_UNAVAILABLE' }, headers);

    if (route.pathname.endsWith('/config') && request.method === 'GET') {
      return json(200, { schemaVersion:1, supabaseUrl:DEV_URL, supabasePublishableKey:anonKey }, headers);
    }
    if (!route.pathname.endsWith('/accept') || request.method !== 'POST') return json(404, { error:'NOT_FOUND' }, headers);
    const bearer = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(request.headers.get('authorization') || '')?.[1];
    if (!bearer) return json(401, { error:'AUTH_REQUIRED' }, headers);
    let body;
    try {
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.byteLength > 2048) return json(413, { error:'INVALID_REQUEST' }, headers);
      body = JSON.parse(new TextDecoder().decode(bytes));
    } catch { return json(400, { error:'INVALID_REQUEST' }, headers); }
    if (!body || Object.keys(body).length !== 1 || typeof body.invitationToken !== 'string' || !TOKEN.test(body.invitationToken)) return json(400, { error:'INVALID_REQUEST' }, headers);
    let user;
    try {
      user = await callJson(`${DEV_URL}/auth/v1/user`, { headers:{ apikey:anonKey, authorization:`Bearer ${bearer}` } });
    } catch { return json(401, { error:'INVALID_SESSION' }, headers); }
    if (!UUID.test(user?.id || '') || user.is_anonymous === true || !(user.email_confirmed_at || user.confirmed_at || user.phone_confirmed_at)) return json(403, { error:'VERIFIED_ACCOUNT_REQUIRED' }, headers);
    const hashBytes = new Uint8Array(await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(body.invitationToken)));
    const tokenSha256 = [...hashBytes].map(value => value.toString(16).padStart(2,'0')).join('');
    if (!HASH.test(tokenSha256)) return json(400, { error:'INVALID_REQUEST' }, headers);
    let result;
    try {
      result = await callJson(`${DEV_URL}/rest/v1/rpc/accept_membership_access_invitation_v2`, {
        method:'POST', headers:{ apikey:serviceKey, authorization:`Bearer ${serviceKey}`, 'content-type':'application/json' },
        body:JSON.stringify({ p_member_id:user.id, p_token_sha256:tokenSha256 }),
      });
    } catch { return json(503, { error:'INVITATION_ACCEPTANCE_UNAVAILABLE' }, headers); }
    if (Array.isArray(result)) result = result[0];
    if (typeof result === 'string') result = { result };
    const outcome = result?.result;
    if (outcome === 'accepted' || outcome === 'already_accepted') {
      return json(200, { schemaVersion:1, result:outcome, benefit:result.benefit_key === 'vip_six_months' || result.benefit_key === 'friends_30' ? result.benefit_key : null }, headers);
    }
    if (outcome === 'expired' || outcome === 'revoked') return json(410, { error:'INVITATION_EXPIRED' }, headers);
    if (outcome === 'unverified_member') return json(403, { error:'VERIFIED_ACCOUNT_REQUIRED' }, headers);
    if (outcome === 'invalid') return json(404, { error:'INVITATION_NOT_AVAILABLE' }, headers);
    if (outcome === 'member_has_access') return json(409, { error:'MEMBERSHIP_ALREADY_ACTIVE' }, headers);
    return json(503, { error:'INVITATION_ACCEPTANCE_UNAVAILABLE' }, headers);
  };
}
