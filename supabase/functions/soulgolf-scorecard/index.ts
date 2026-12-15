import {productionOrigin, requireProductionMember} from '../_shared/production-member-access.mjs';
import { createGolfCourseScorecardLookup } from '../_shared/golfcourseapi-scorecard.mjs';

const development = 'https://rhkaerduobytsmezllpe.supabase.co';
const respond = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

Deno.serve(async request => {
  if (request.method !== 'POST') return respond(405, { error: 'METHOD_NOT_ALLOWED' });
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const key = Deno.env.get('GOLFCOURSEAPI_API_KEY');
  const production = url === productionOrigin;
  if ((!production && url !== development) || !anon) return respond(503, { error: 'SCORECARD_UNAVAILABLE' });

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return respond(401, { error: 'SIGN_IN_REQUIRED' });
  try {
    if (production) {
      const member = await requireProductionMember(request, { origin: url, publishableKey: anon });
      if (member.status !== 200) return respond(member.status, { error: member.code });
    } else {
      const user = await fetch(development + '/auth/v1/user', {
        headers: { authorization, apikey: anon },
        signal: AbortSignal.timeout(5000),
      });
      if (!user.ok) return respond(401, { error: 'SIGN_IN_REQUIRED' });
      const member = await user.json();
      if (!member.id || member.is_anonymous) return respond(401, { error: 'SIGN_IN_REQUIRED' });
    }
    if (!key) return respond(503, { error: 'SCORECARD_UNAVAILABLE' });

    const raw = await request.text();
    if (raw.length > 2048) return respond(400, { error: 'INVALID_COURSE' });
    let body;
    try { body = JSON.parse(raw); } catch { return respond(400, { error: 'INVALID_COURSE' }); }
    const fields = ['clubName', 'layout', 'city', 'region', 'country'] as const;
    if (!body || fields.some(field => typeof body[field] !== 'string' ||
      !body[field].trim() || body[field].length > 150)) return respond(400, { error: 'INVALID_COURSE' });
    const scorecard = await createGolfCourseScorecardLookup({
      apiKey: key,
      fetcher: async (input, init) => {
        try {
          const response = await fetch(input, init);
          if (!response.ok) console.info(JSON.stringify({component:'soulgolf-scorecard',outcome:'provider_http_error',status:response.status}));
          return response;
        } catch (error) {
          console.info(JSON.stringify({component:'soulgolf-scorecard',outcome:error instanceof DOMException && error.name==='TimeoutError'?'provider_timeout':'provider_request_failed'}));
          throw error;
        }
      },
    })(body);
    console.info(JSON.stringify({component:'soulgolf-scorecard',outcome:scorecard?'matched':'no_usable_scorecard'}));
    return respond(200, { scorecard });
  } catch {
    return respond(503, { error: 'SCORECARD_UNAVAILABLE' });
  }
});
