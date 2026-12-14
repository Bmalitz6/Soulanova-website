type RecordValue = Record<string, unknown>;
type Point = { latitude: number; longitude: number };
type Layout = { id: string; club: string; name: string; holes: 9 | 18 };
const development = 'https://rhkaerduobytsmezllpe.supabase.co';
const origin = 'https://api-connect.igolf.com/rest/action/';
const courseId = /^[A-Za-z0-9_-]{12}$/;
const polygonTypes = ['Perimeter', 'Fairway', 'Water', 'Bunker', 'Teebox', 'Green'] as const;
const budgetScript = `
local reserved = tonumber(redis.call('GET', KEYS[1]) or '0')
if reserved + 3 > 90 then return 0 end
redis.call('INCRBY', KEYS[1], 3)
redis.call('EXPIREAT', KEYS[1], ARGV[1])
return 1`;
const encoder = new TextEncoder();
const respond = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const record = (value: unknown): RecordValue =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
const rows = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const text = (value: unknown, max = 100) =>
  typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

export function readIgolfLayouts(value: string | undefined): Layout[] {
  const data = JSON.parse(value ?? '[]');
  if (!Array.isArray(data) || data.length > 12) return [];
  const layouts = data.flatMap<Layout>(item => {
    const row = record(item);
    const id = text(row.id, 12), club = text(row.club), name = text(row.name), holes = row.holes;
    return courseId.test(id) && club && name && (holes === 9 || holes === 18)
      ? [{ id, club, name, holes }] : [];
  });
  return new Set(layouts.map(item => item.id)).size === layouts.length ? layouts : [];
}

function sourcePoints(value: unknown, min: number): Point[][] {
  const raw = record(record(value).Shapes).Shape;
  return (Array.isArray(raw) ? raw : [raw]).slice(0, 35).flatMap(shape => {
    const pointsText = record(shape).Points;
    if (typeof pointsText !== 'string' || pointsText.length > 95_000) return [];
    const points = pointsText.split(',').map(position => {
      const [longitude, latitude] = position.trim().split(/\s+/).map(Number);
      return { latitude, longitude };
    });
    if (points.length < min || points.length > 2000 || !points.every(point =>
      Number.isFinite(point.latitude) && Math.abs(point.latitude) < 85 &&
      Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180)) return [];
    return [points];
  });
}

export function normalizeIgolfPreview(layout: Layout, teeValue: unknown, cardValue: unknown, vectorValue: unknown) {
  const tees = record(teeValue), card = record(cardValue), vector = record(vectorValue);
  if ([tees, card, vector].some(value => value.Status !== 1) || tees.courseNumHoles !== layout.holes ||
      card.id_course !== layout.id || vector.id_course !== layout.id) throw Error('Unexpected course identity');
  const geometry = record(vector.vectorGPSObject);
  if (geometry.HoleCount !== layout.holes) throw Error('Unexpected hole count');
  const cardOptions = rows(tees.teesList).slice(0, 24).flatMap((value, index) => {
    const tee = record(value), name = text(tee.teeName, 45);
    const group = tee.gender === 'wmn' ? 'Women' : tee.gender === 'men' ? 'Men' : '';
    const facts = rows(group === 'Women' ? card.wmnScorecardList : card.menScorecardList);
    if (!group || facts.length !== 1 || !name) return [];
    const score = record(facts[0]);
    const yardage = rows(tee.ydsHole).slice(0, layout.holes);
    const pars = rows(score.parHole).slice(0, layout.holes);
    const indices = rows(score.hcpHole).slice(0, layout.holes);
    if (yardage.length !== layout.holes || pars.length !== layout.holes ||
        !yardage.every(value => integer(value, 1, 1500)) ||
        !pars.every(value => integer(value, 3, 6))) return [];
    return [{ id: String(index), name, group, holes: yardage.map((yards, index) => ({
      number: index + 1, yards, par: pars[index],
      strokeIndex: integer(indices[index], 1, 18) ? indices[index] : null,
    })) }];
  });
  const maps = rows(record(geometry.Holes).Hole).flatMap(value => {
    const hole = record(value), number = hole.HoleNumber;
    if (!integer(number, 1, layout.holes)) return [];
    const tee = sourcePoints(hole.Teeboxcenter, 1)[0]?.[0];
    const green = sourcePoints(hole.Greencenter, 1)[0]?.[0];
    const outlines = polygonTypes.flatMap(kind => sourcePoints(hole[kind], 3).map(points => ({ kind, points })));
    if (!tee || !green || Math.hypot(tee.latitude - green.latitude, tee.longitude - green.longitude) < 0.00001 ||
        !outlines.some(outline => outline.kind === 'Green')) return [];
    return [{ number, tee, green, outlines }];
  });
  if (new Set(maps.map(map => map.number)).size !== maps.length) throw Error('Duplicate mapped hole');
  if (!cardOptions.length || !maps.length) throw Error('Trial data unavailable');
  return { layout, tees: cardOptions, maps };
}

async function requestIgolf(fetcher: typeof fetch, api: string, secret: string, action: string, id: string) {
  const stamp = new Date().toISOString().slice(2, 19).replace(/\D/g, '') + 'GMT+00:00';
  const common = [action, api, '1.1', '2.0', 'HmacSHA256', stamp, 'JSON'];
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(common.join('/')));
  const signature = btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const response = await fetcher(origin + [...common.slice(0, 5), signature, ...common.slice(5)].join('/'), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(action === 'CourseTeeDetails' ? { id_course: id, detailLevel: 2 } : { id_course: id }),
    redirect: 'error', signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw Error('iGolf upstream unavailable');
  const raw = await response.text();
  if (raw.length > 2_000_000) throw Error('iGolf payload too large');
  return JSON.parse(raw);
}

export function createIgolfTrialHandler(env: (name: string) => string | undefined, fetcher = fetch) {
  return async (request: Request) => {
    if (request.method !== 'POST') return respond(405, { error: 'METHOD_NOT_ALLOWED' });
    const auth = request.headers.get('Authorization');
    if (!auth?.startsWith('Bearer ')) return respond(401, { error: 'SIGN_IN_REQUIRED' });
    const anon = env('SUPABASE_ANON_KEY'), owner = env('IGOLF_TRIAL_OWNER_EMAIL');
    const expires = Date.parse(env('IGOLF_TRIAL_EXPIRES') ?? '');
    if (!anon || !owner || env('SUPABASE_URL') !== development || !Number.isFinite(expires) || expires <= Date.now()) {
      return respond(503, { error: 'TRIAL_UNAVAILABLE' });
    }
    try {
      const session = await fetcher(development + '/auth/v1/user', {
        headers: { Authorization: auth, apikey: anon }, redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      if (!session.ok) return respond(401, { error: 'SIGN_IN_REQUIRED' });
      const member = await session.json();
      if (member.is_anonymous || typeof member.id !== 'string' || !member.email_confirmed_at ||
          typeof member.email !== 'string' || member.email.toLowerCase() !== owner.toLowerCase()) {
        return respond(403, { error: 'TRIAL_NOT_ENABLED_FOR_ACCOUNT' });
      }
      const raw = await request.text();
      if (raw.length > 256) return respond(400, { error: 'INVALID_REQUEST' });
      let body;
      try { body = record(JSON.parse(raw)); } catch { return respond(400, { error: 'INVALID_REQUEST' }); }
      const layouts = readIgolfLayouts(env('IGOLF_TRIAL_LAYOUTS'));
      if (!layouts.length) return respond(503, { error: 'TRIAL_UNAVAILABLE' });
      if (body.action === 'catalog') return respond(200, { layouts, expires });
      const layout = layouts.find(item => item.id === body.id);
      if (body.action !== 'layout' || !layout) return respond(400, { error: 'INVALID_LAYOUT' });
      const api = env('IGOLF_TRIAL_API_KEY'), secret = env('IGOLF_TRIAL_SECRET_KEY');
      const redis = new URL(env('UPSTASH_REDIS_REST_URL') ?? '');
      const redisToken = env('UPSTASH_REDIS_REST_TOKEN');
      if (!api || !/^[A-Za-z0-9_.~-]{15}$/.test(api) || secret?.length !== 30 ||
          !redisToken || redis.protocol !== 'https:' || redis.href !== redis.origin + '/') {
        return respond(503, { error: 'TRIAL_UNAVAILABLE' });
      }
      const reserved = await fetcher(redis.origin, {
        method: 'POST', headers: { Authorization: 'Bearer ' + redisToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(['EVAL', budgetScript, '1', 'soulanova:igolf:owner-trial:requests', String(Math.ceil(expires / 1000))]),
        redirect: 'error', signal: AbortSignal.timeout(3000),
      });
      if (!reserved.ok || (await reserved.json()).result !== 1) return respond(429, { error: 'TRIAL_REQUEST_LIMIT' });
      const [tee, card, vector] = await Promise.all(['CourseTeeDetails', 'CourseScorecardDetails', 'CourseGPSVectorDetails']
        .map(action => requestIgolf(fetcher, api, secret, action, layout.id)));
      if (expires <= Date.now()) return respond(503, { error: 'TRIAL_UNAVAILABLE' });
      return respond(200, { ...normalizeIgolfPreview(layout, tee, card, vector), expires });
    } catch {
      return respond(503, { error: 'TRIAL_UNAVAILABLE' });
    }
  };
}
