import {productionOrigin, requireProductionMember} from '../_shared/production-member-access.mjs';

const upstreamOrigin = 'https://api.opengolfapi.org';
const courseId = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const courseRoute = new RegExp('^(?:/api/v1/courses/' + courseId + '|/v1/courses/' + courseId + '/(?:holes|tees))$', 'i');
const featureCourse = new RegExp('^' + courseId + '$', 'i');
const searchParams = new Set(['q', 'state', 'limit', 'offset', 'lat', 'lng', 'radius_mi']);
const cache = new Map<string, {body: string; expiresAt: number}>();
const pending = new Map<string, Promise<{status: number; body: string; retryAfter?: string}>>();
let retryAfter = 0;

function allowedPath(path: unknown) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.length > 700) return;
  const url = new URL(path, upstreamOrigin);
  if (url.origin !== upstreamOrigin || url.hash || url.username || url.password) return;
  const params = url.searchParams;
  if (params.size !== new Set(params.keys()).size) return;
  if (url.pathname === '/api/v1/courses/search') {
    if ([...params.keys()].some(name => !searchParams.has(name))) return;
    if (!/^(?:[1-9]|[1-9][0-9]|100)$/.test(params.get('limit') ?? '') ||
        !/^\d{1,5}$/.test(params.get('offset') ?? '') ||
        (params.get('q')?.length ?? 0) > 120 ||
        (params.has('state') && !/^[A-Z]{2}$/.test(params.get('state')!))) return;
    if (params.has('lat') || params.has('lng') || params.has('radius_mi')) {
      const lat = params.get('lat'), lng = params.get('lng');
      if (!lat || !lng || !/^-?\d+(?:\.\d+)?$/.test(lat) || !/^-?\d+(?:\.\d+)?$/.test(lng) ||
          Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180 ||
          !['5', '10', '25', '50'].includes(params.get('radius_mi') ?? '')) return;
    } else if (!params.get('q')?.trim() && !params.has('state')) return;
  } else if (url.pathname === '/api/v1/features') {
    if (params.size !== 2 || !featureCourse.test(params.get('course') ?? '') ||
        !/^(?:[1-9]|1[0-8])$/.test(params.get('hole') ?? '')) return;
  } else if (!courseRoute.test(url.pathname) || params.size) return;
  params.sort();
  return url;
}

async function readProvider(url: URL, credential: string) {
  const response = await fetch(url.href, {
    headers: {Accept: 'application/json', Authorization: 'Bearer ' + credential},
    redirect: 'error', signal: AbortSignal.timeout(6500),
  });
  if (response.status === 429) {
    const retry = response.headers.get('retry-after') ?? response.headers.get('x-ratelimit-reset');
    const delay = retry && /^\d+$/.test(retry) ? Number(retry) : retry ? (Date.parse(retry) - Date.now()) / 1000 : 60;
    const seconds = Math.max(1, Number.isFinite(delay) ? Math.ceil(delay) : 60);
    retryAfter = Date.now() + seconds * 1000;
    return {status: 429, body: '{"error":"OPEN_GOLF_RATE_LIMITED"}', retryAfter: String(seconds)};
  }
  if (!response.ok) {
    const status = response.status === 404 ? 404 : 502;
    return {status, body: '{"error":"OPEN_GOLF_READ_FAILED"}'};
  }
  const body = await response.text();
  JSON.parse(body);
  if (body.length <= 400_000) {
    cache.set(url.href, {body, expiresAt: Date.now() + 300_000});
    if (cache.size > 40) cache.delete(cache.keys().next().value!);
  }
  return {status: 200, body};
}

Deno.serve(async request => {
  if (request.method !== 'POST') return Response.json({error: 'METHOD_NOT_ALLOWED'}, {status: 405});
  const origin = Deno.env.get('SUPABASE_URL') ?? productionOrigin;
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY');
  const access = await requireProductionMember(request, {origin, publishableKey});
  if (access.status !== 200) return Response.json({error: access.code}, {status: access.status});
  const input = await request.text();
  if (input.length > 1000) return Response.json({error: 'INVALID_OPEN_GOLF_READ'}, {status: 400});
  let url: URL | undefined;
  try { url = allowedPath(JSON.parse(input)?.path); } catch { /* malformed request */ }
  if (!url) return Response.json({error: 'INVALID_OPEN_GOLF_READ'}, {status: 400});
  const credential = Deno.env.get('OPEN_GOLF_API_KEY')?.trim();
  if (!credential) return Response.json({error: 'OPEN_GOLF_KEY_UNAVAILABLE'}, {status: 503});
  const cached = cache.get(url.href);
  const headers = new Headers({'Content-Type': 'application/json', 'Cache-Control': 'private, no-store'});
  if (cached && cached.expiresAt > Date.now()) return new Response(cached.body, {headers});
  if (retryAfter > Date.now()) {
    headers.set('Retry-After', String(Math.ceil((retryAfter - Date.now()) / 1000)));
    return new Response('{"error":"OPEN_GOLF_RATE_LIMITED"}', {status: 429, headers});
  }
  try {
    let work = pending.get(url.href);
    if (!work) {
      const key = url.href;
      work = readProvider(url, credential).finally(() => pending.delete(key));
      pending.set(key, work);
    }
    const result = await work;
    if (result.retryAfter) headers.set('Retry-After', result.retryAfter);
    return new Response(result.body, {status: result.status, headers});
  } catch {
    return Response.json({error: 'OPEN_GOLF_READ_FAILED'}, {status: 502});
  }
});
