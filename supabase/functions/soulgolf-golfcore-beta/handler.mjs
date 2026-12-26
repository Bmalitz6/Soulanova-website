import {productionOrigin, requireProductionMember} from '../_shared/production-member-access.mjs';

export const contentOrigin = 'https://rhkaerduobytsmezllpe.supabase.co';
export const bucket = 'soulgolf-golfcore-testflight';
const courseIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const revisionPattern = /^[a-f0-9]{64}$/;
const respond = (status, body) => Response.json(body, {
  status, headers: {'Cache-Control': 'private, no-store', Vary: 'Authorization'},
});

export function golfCoreBetaStore({origin, serviceRoleKey, fetcher = fetch}) {
  async function load(path, maxBytes) {
    const response = await fetcher(origin + '/storage/v1/object/authenticated/' + bucket + '/' + path, {
      headers: {authorization: 'Bearer ' + serviceRoleKey, apikey: serviceRoleKey, accept: 'application/json'},
      redirect: 'error',
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw Error('Scorecard storage unavailable');
    const text = await response.text();
    if (text.length > maxBytes) throw Error('Scorecard storage payload exceeds size limit');
    return JSON.parse(text);
  }

  return async publicCourseId => {
    if (origin !== contentOrigin || !serviceRoleKey) throw Error('Scorecard storage is unconfigured');
    const manifest = await load('current.json', 2048);
    if (manifest?.schemaVersion !== 1 || !revisionPattern.test(manifest.revision ?? '')) {
      throw Error('Invalid GolfCore publication');
    }
    const shard = await load(manifest.revision + '/' + publicCourseId[0] + '.json', 1_500_000);
    const card = Object.hasOwn(shard, publicCourseId) ? shard[publicCourseId] : null;
    if (card && (card.id !== publicCourseId || card.provider !== 'GolfCore' ||
        card.schema !== 'soulgolf-golfcore-scorecard-v1')) throw Error('Invalid GolfCore scorecard');
    return card;
  };
}

export function createGolfCoreBetaHandler({origin, productionPublicKey, readCard, memberFetch = fetch}) {
  return async request => {
    if (request.method !== 'POST') return respond(405, {error: 'METHOD_NOT_ALLOWED'});
    if (origin !== contentOrigin) return respond(503, {error: 'SCORECARD_UNAVAILABLE'});
    const member = await requireProductionMember(request, {
      origin: productionOrigin, publishableKey: productionPublicKey, fetcher: memberFetch,
    });
    if (member.status !== 200) return respond(member.status, {error: member.code});
    let courseId;
    try {
      const raw = await request.text();
      if (raw.length > 512) return respond(400, {error: 'INVALID_COURSE'});
      courseId = JSON.parse(raw)?.courseId;
    } catch {
      return respond(400, {error: 'INVALID_COURSE'});
    }
    if (typeof courseId !== 'string' || !courseIdPattern.test(courseId)) return respond(400, {error: 'INVALID_COURSE'});
    try {
      const card = await readCard(courseId);
      return card ? respond(200, card) : respond(404, {error: 'SCORECARD_MISSING'});
    } catch {
      return respond(503, {error: 'SCORECARD_UNAVAILABLE'});
    }
  };
}
