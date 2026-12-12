import { createGolfCourseScorecardLookup } from '../_shared/golfcourseapi-scorecard.mjs';

const development = 'https://rhkaerduobytsmezllpe.supabase.co';
const respond = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

Deno.serve(async request => {
  if (request.method !== 'POST') return respond(405, { error: 'METHOD_NOT_ALLOWED' });
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const key = Deno.env.get('GOLFCOURSEAPI_API_KEY');
  if (url !== development || !anon || !key) return respond(503, { error: 'SCORECARD_UNAVAILABLE' });

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return respond(401, { error: 'SIGN_IN_REQUIRED' });
  try {
    const user = await fetch(development + '/auth/v1/user', {
      headers: { authorization, apikey: anon },
      signal: AbortSignal.timeout(5000),
    });
    if (!user.ok) return respond(401, { error: 'SIGN_IN_REQUIRED' });
    const member = await user.json();
    if (!member.id || member.is_anonymous) return respond(401, { error: 'SIGN_IN_REQUIRED' });

    const raw = await request.text();
    if (raw.length > 2048) return respond(400, { error: 'INVALID_COURSE' });
    let body;
    try { body = JSON.parse(raw); } catch { return respond(400, { error: 'INVALID_COURSE' }); }
    const fields = ['clubName', 'layout', 'city', 'region', 'country'] as const;
    if (!body || fields.some(field => typeof body[field] !== 'string' ||
      !body[field].trim() || body[field].length > 150)) return respond(400, { error: 'INVALID_COURSE' });
    const scorecard = await createGolfCourseScorecardLookup({ apiKey: key })(body);
    return respond(200, { scorecard });
  } catch {
    return respond(503, { error: 'SCORECARD_UNAVAILABLE' });
  }
});
