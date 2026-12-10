import catalog from './catalog.json' with { type: 'json' };

import chairYogaCatalog from './chair-yoga-catalog.json' with { type: 'json' };

const origin = Deno.env.get('SUPABASE_URL');
const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const developmentOrigin = 'https://rhkaerduobytsmezllpe.supabase.co';
const bucket = 'soulanova-paid-media-dev';
const allowedFiles = new Set<string>(catalog);
const ttl = 1800;
const json = (status: number, body: object) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store' },
});

Deno.serve(async request => {
  if (request.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  if (origin !== developmentOrigin || !anonKey || !serviceKey) return json(503, { error: 'UNAVAILABLE' });
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return json(401, { error: 'SIGN_IN_REQUIRED' });
  const memberHeaders = { apikey: anonKey, authorization };
  try {
    const identity = await fetch(origin + '/auth/v1/user', { headers: memberHeaders });
    if (!identity.ok) return json(401, { error: 'SIGN_IN_REQUIRED' });
    const user = await identity.json();
    if (!user.id || user.is_anonymous === true) return json(401, { error: 'SIGN_IN_REQUIRED' });

    const entitlement = await fetch(origin + '/rest/v1/rpc/soulanova_get_my_all_access', {
      method: 'POST', headers: { ...memberHeaders, 'Content-Type': 'application/json' }, body: '{}',
    });
    if (!entitlement.ok) return json(503, { error: 'UNAVAILABLE' });
    const value = await entitlement.json();
    const access = Array.isArray(value) && value.length === 1 ? value[0] : value;
    if (access?.schemaVersion !== 1 || access.memberId !== user.id || access.entitlementKey !== 'soulanova_all_access' ||
        access.active !== true || (access.accessUntil !== null && !(Date.parse(access.accessUntil) > Date.now()))) {
      return json(403, { error: 'MEMBERSHIP_REQUIRED' });
    }

    const body = await request.json().catch(() => null);
    const chairYoga = body?.program === 'chair-yoga';
    const folder = chairYoga ? 'chair-yoga' : 'meditation';
    const voice = body?.voice;
    const ocean = body?.ocean;
    const movementId = body?.movementId;
    const pass = body?.pass;
    const movement = chairYoga && typeof movementId === 'string' && Object.hasOwn(chairYogaCatalog, movementId)
      ? (chairYogaCatalog as Record<string, { video: string; tracks: Record<string, string> }>)[movementId] : null;
    if (chairYoga) {
      if (!movement || !Number.isInteger(pass) || pass < 1 || pass > 4) return json(400, { error: 'INVALID_MOVEMENT' });
    } else if (body?.program !== 'meditation' || typeof voice !== 'string' || typeof ocean !== 'string' ||
        !voice.endsWith('_Voice.mp3') || ocean.endsWith('_Voice.mp3') || !allowedFiles.has(voice) || !allowedFiles.has(ocean)) {
      return json(400, { error: 'INVALID_SESSION' });
    }

    const expiresAt = Date.now() + ttl * 1000;
    const sign = async (filename: string) => {
      const object = `${bucket}/soulanova-member-media-stage/${folder}/${encodeURIComponent(filename)}`;
      const result = await fetch(origin + '/storage/v1/object/sign/' + object, {
        method: 'POST', headers: { apikey: serviceKey, authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: ttl }),
      });
      if (!result.ok) throw new Error('Storage unavailable');
      const { signedURL } = await result.json();
      const expectedPath = '/object/sign/' + object + '?token=';
      if (typeof signedURL !== 'string' || !signedURL.startsWith(expectedPath)) throw new Error('Invalid storage response');
      return origin + '/storage/v1' + signedURL;
    };
    if (movement) {
      const narration = movement.tracks[String(pass)];
      const [videoURL, narrationURL] = await Promise.all([sign(movement.video), narration ? sign(narration) : null]);
      return json(200, { videoURL, narrationURL, expiresAt });
    }
    const [voiceURL, oceanURL] = await Promise.all([sign(voice), sign(ocean)]);
    return json(200, { voiceURL, oceanURL, expiresAt });
  } catch {
    return json(503, { error: 'UNAVAILABLE' });
  }
});
